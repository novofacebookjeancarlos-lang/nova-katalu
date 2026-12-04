import type { SupabaseClient } from "@supabase/supabase-js";
import { asaas, asaasEnvironment, settle, type Charge, type AsaasEnvironment } from "../../lib/asaas.server.ts";
import { accountContext } from "./billing-durable-queue.server.ts";
import { billingControls } from "./billing-durable-policy.ts";
import { recoverAsaasCustomer } from "./asaas-customer.server.ts";
import { ensurePlanProvider } from "./plan-provider.server.ts";
import { ensureUpgradeProvider, type UpgradeContract } from "./upgrade-provider.server.ts";
import { enqueueObservationIfDurable } from "./billing-observation.server.ts";
import { processReservedTopup } from "../merchant-ai/topups.server.ts";
import { type BillingIdentity, validBillingIdentity } from "./billing-document.ts";
import { loadPixPayment } from "./pix-payment.server.ts";
import { topupStatus } from "../merchant-ai/topups.server.ts";
import { centsFromAsaas } from "./asaas-snapshot.ts";
import type { PixPayment } from "./pix-payment.ts";

type Scope = { storeId: string; actorId: string; provider: { environment: AsaasEnvironment; accountId: string } };
type Intent = Scope & {
 operationId:string; quoteId:string; offerId:string; serviceCode:string; externalReference:string;
 priceVersion:string; amountCents:number; kind:"recurring"|"one_time"; currency:"BRL";
};
type Target = {
 operationId:string; quoteId:string; offerId:string; storeId:string; actorId:string;
 environment:AsaasEnvironment; accountId:string; externalReference:string; priceVersion:string;
 serviceCode:string; cycle:"MONTHLY"|"ONE_TIME"; amountCents:number;
 state:"reserved"|"pending"|"reconciling"|"confirmed";
 contract:(Omit<UpgradeContract,"kind"> & {kind:UpgradeContract["kind"]|"plan";customer_creating_since:string|null})|null;
 topup:{id:string;provider_id:string|null;attempted_at:string|null}|null;
};
type Result = {operationId:string;state:"pending"|"reconciling"|"confirmed"};
type Evidence = {
 evidenceId:string; provider:Scope["provider"]; providerPaymentId:string; contractId:string|null;
 operationId:string;externalReference:string;currency:"BRL";grossCents:number;refundedCents:number;
 state:"pending"|"confirmed"|"partially_refunded"|"refunded"|"disputed"|"chargeback"|"reversed";
 verifiedAt:string;verifiedBy:"asaas_adapter";
};
function scopeArgs(scope:Scope,operationId:string) {
 return {p_store:scope.storeId,p_actor:scope.actorId,p_environment:scope.provider.environment,
  p_account:scope.provider.accountId,p_operation:operationId};
}
async function verifiedScope(db:SupabaseClient,scope:Scope){
 if(scope.provider.environment!==asaasEnvironment()||
   await accountContext(db,scope.provider.environment,true)!==scope.provider.accountId)throw Error("BILLING_QUOTE_SCOPE");
}
function checkTarget(target:Target,intent:Intent){
 if(!target||target.operationId!==intent.operationId||target.quoteId!==intent.quoteId||target.offerId!==intent.offerId||
  target.storeId!==intent.storeId||target.actorId!==intent.actorId||target.environment!==intent.provider.environment||
  target.accountId!==intent.provider.accountId||target.externalReference!==intent.externalReference||
  target.priceVersion!==intent.priceVersion||target.serviceCode!==intent.serviceCode||target.amountCents!==intent.amountCents||
  (target.cycle==="MONTHLY")!==(intent.kind==="recurring")||intent.currency!=="BRL")throw Error("BILLING_QUOTE_MISMATCH");
 return target;
}
async function targetFor(db:SupabaseClient,intent:Intent,allocate:boolean){
 const {data,error}=await db.rpc("billing_quote_target",{...scopeArgs(intent,intent.operationId),p_allocate:allocate});
 if(error||!data)throw Error("BILLING_QUOTE_UNAVAILABLE");
 return checkTarget(data as Target,intent);
}
const readOnlyAsaas:typeof asaas=async<T>(path:string,init?:RequestInit)=>{
 if(init?.method&&init.method!=="GET")throw Error("BILLING_RECOVERY_READ_ONLY");
 return asaas<T>(path,init);
};
async function verifyPayer(shop:string,customer:string){
 const remote=await asaas<{id:string;externalReference?:string}>("/customers/"+encodeURIComponent(customer));
 if(remote.id!==customer||remote.externalReference!==shop)throw Error("BILLING_QUOTE_PAYER");
 return customer;
}
async function queueInvoices(db:SupabaseClient,target:Target,provider:string,payments:Charge[]){
 if(!Array.isArray(payments)||payments.length>100||payments.some(p=>p.subscription!==provider||
  p.customer!==target.contract?.customer_ref||!/^pay_[a-zA-Z0-9_]{1,145}$/.test(p.id)))throw Error("BILLING_QUOTE_PAYMENT_SCOPE");
 for(const payment of payments){
  if(!await enqueueObservationIfDurable(db,target.environment,payment.id))throw Error("BILLING_INBOX_UNAVAILABLE");
 }
}
async function processPlan(db:SupabaseClient,target:Target,identity:BillingIdentity|undefined,create:boolean){
 const row=target.contract!;
 if(!row.provider_id&&row.monthly_cents!==target.amountCents)throw Error("BILLING_QUOTE_MISMATCH");
 // The existing plan provider owns its original reference, creation CAS and binding.
 // A status refresh cannot create a new payer or subscription.
 if(!row.customer_ref){
  if(!create||!identity||!validBillingIdentity(identity))throw Error("BILLING_QUOTE_PAYER_REQUIRED");
 }
 const due=row.first_due_on;if(!due)throw Error("BILLING_QUOTE_DUE");
 const id=identity??{name:"",cpfCnpj:"",email:""};
 const getCustomer=async()=>verifyPayer(target.storeId,row.customer_ref);
 const deps=row.customer_ref?{asaas:create?asaas:readOnlyAsaas,getCustomer,settle}:undefined;
 if(!create&&!deps)throw Error("BILLING_RECOVERY_READ_ONLY");
 const result=await ensurePlanProvider(db,target.storeId,row,id,due,undefined,deps);
 const {data:linked,error}=await db.from("subscriptions").select("customer_ref,provider_id")
  .eq("id",row.id).eq("store_id",target.storeId).single();
 if(error||linked?.provider_id!==result.provider||!linked.customer_ref)throw Error("BILLING_QUOTE_BINDING");
 row.customer_ref=linked.customer_ref;
 await queueInvoices(db,target,result.provider,result.payments);
}
async function processAddon(db:SupabaseClient,target:Target,create:boolean){
 const row=target.contract!;
 if(row.kind==="plan")throw Error("BILLING_QUOTE_SERVICE");
 const provider=await ensureUpgradeProvider({...row,kind:row.kind},{
  request:create?asaas:readOnlyAsaas,
  claim:async()=>{
   if(!create)return false;
   const {data,error}=await db.from("subscriptions").update({creating_since:new Date().toISOString()})
    .eq("id",row.id).eq("store_id",target.storeId).eq("provider_environment",target.environment)
    .eq("monthly_cents",target.amountCents).eq("status","pending").eq("cancel_at_period_end",false)
    .is("provider_id",null).is("creating_since",null).select("id").maybeSingle();
   if(error)throw Error("BILLING_QUOTE_CLAIM");return !!data;
  },
  bind:async(id)=>{
   const {error}=await db.from("subscriptions").update({provider_id:id,creating_since:null})
    .eq("id",row.id).eq("store_id",target.storeId).eq("provider_environment",target.environment)
    .eq("customer_ref",row.customer_ref).eq("monthly_cents",target.amountCents).is("provider_id",null);
   if(error)throw Error("BILLING_QUOTE_BINDING");
   const {data,error:readError}=await db.from("subscriptions").select("provider_id").eq("id",row.id)
    .eq("store_id",target.storeId).eq("provider_environment",target.environment).single();
   if(readError||data?.provider_id!==id)throw Error("BILLING_QUOTE_BINDING");
  },
 });
 const page=await asaas<{data:Charge[]}>("/subscriptions/"+encodeURIComponent(provider)+"/payments?limit=100");
 await queueInvoices(db,target,provider,page.data);
}
async function processTarget(db:SupabaseClient,target:Target,identity:BillingIdentity|undefined,create:boolean){
 if(target.topup){await processReservedTopup(db,target.storeId,target.topup.id,create);return;}
 if(!target.contract)throw Error("BILLING_QUOTE_TARGET_REQUIRED");
 if(!target.contract.provider_id&&target.contract.monthly_cents!==target.amountCents)throw Error("BILLING_QUOTE_MISMATCH");
 if(target.contract.kind==="plan")await processPlan(db,target,identity,create);
 else await processAddon(db,target,create);
}
function paymentAttempted(target:Target){
 return !!(target.contract?.provider_id||target.contract?.creating_since||
  target.topup?.provider_id||target.topup?.attempted_at);
}
function result(target:Target,state:Result["state"]):Result{return {operationId:target.operationId,state};}

/** Concrete implementation of Adão's gateway; no second Asaas client.
 * The legacy provider reference is bound through the exact operation target, while
 * katalu-commercial-<operation> is the immutable commercial correlation.
 * Enabled only on sandbox candidate, after integrated SQL validation.
 */
export function createCommercialBillingGateway(db:SupabaseClient,identity?:BillingIdentity){
 return {
  async prepare(intent:Intent):Promise<Result>{
   await verifiedScope(db,intent);
   let target=await targetFor(db,intent,false);
   if(target.state==="confirmed")return result(target,"confirmed");
   if(process.env.BILLING_COMMERCIAL_GATEWAY_ENABLED!=="true"||intent.provider.environment!=="sandbox"||
      !billingControls().newContracts)throw Error("BILLING_QUOTE_CREATION_DISABLED");
   if(!target.contract&&!target.topup)target=await targetFor(db,intent,true);
   try{await processTarget(db,target,identity,true);}
   catch{ return result(target,"reconciling"); }
   const fresh=await targetFor(db,intent,false);
   return result(fresh,fresh.state==="confirmed"?"confirmed":"pending");
  },
  async recover(intent:Intent):Promise<Result|null>{
   await verifiedScope(db,intent);
   const target=await targetFor(db,intent,false);
   if(target.state==="confirmed")return result(target,"confirmed");
   if(!paymentAttempted(target)){
     if(target.contract?.customer_creating_since&&!target.contract.customer_ref){
       try{if(!await recoverAsaasCustomer(db,target.storeId))return result(target,"reconciling");}
       catch{return result(target,"reconciling");}
     }
     return null; // no payment POST attempted; explicit acceptance may proceed, status remains read-only
   }
   try{await processTarget(db,target,undefined,false);}
   catch{return result(target,"reconciling");}
   const fresh=await targetFor(db,intent,false);
   return result(fresh,fresh.state==="confirmed"?"confirmed":"pending");
  },
  async evidence(context:Scope,operationId:string):Promise<readonly Evidence[]>{
   await verifiedScope(db,context);
   const {data,error}=await db.rpc("billing_quote_evidence",scopeArgs(context,operationId));
   if(error||!Array.isArray(data))throw Error("BILLING_QUOTE_EVIDENCE");
   return data as Evidence[];
  },
 };
}

const uuidPattern=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
function quoteIdentity(value:unknown):string {
 if(typeof value!=="string"||!uuidPattern.test(value))throw Error("BILLING_QUOTE_INVALID");
 return value;
}
function canAcceptQuote(environment:AsaasEnvironment){
 return environment==="sandbox"&&process.env.BILLING_COMMERCIAL_GATEWAY_ENABLED==="true"&&billingControls().newContracts;
}

async function loadQuotePix(db:SupabaseClient,target:Target):Promise<PixPayment|null>{
 if(target.topup)return (await topupStatus(db,target.storeId,target.topup.id)).pix;
 const row=target.contract;
 const provider=row?.provider_id;
 if(!row||!provider)return null;
 const page=await asaas<{data:Charge[];hasMore:boolean}>("/subscriptions/"+encodeURIComponent(provider)+"/payments?limit=100");
 if(!Array.isArray(page.data)||page.hasMore!==false)throw Error("BILLING_QUOTE_PAYMENT_SCOPE");
 if(page.data.some(p=>p.subscription!==provider||p.customer!==row.customer_ref))throw Error("BILLING_QUOTE_PAYMENT_SCOPE");
 const matching=page.data.filter(p=>p.dueDate===row.first_due_on&&["PENDING","OVERDUE"].includes(p.status)
   &&centsFromAsaas(p.value)===target.amountCents);
 if(matching.length>1)throw Error("BILLING_QUOTE_PAYMENT_SCOPE");
 return matching.length===1?loadPixPayment(matching[0].id,provider,target.amountCents):null;
}

/** Existing authenticated checkout transport. Adão owns quote acceptance and reservation.
 * The provider receives only a persisted scoped intent. Recovery cannot create a payment.
 */
export async function startCommercialQuote(db:SupabaseClient,environment:AsaasEnvironment,shop:string,
 actor:{id:string;email:string},body:Record<string,unknown>){
 const accept=body.action==="acceptQuote";
 if(!accept&&body.action!=="recoverQuote")throw Error("BILLING_QUOTE_INVALID");
 if(accept&&!canAcceptQuote(environment))throw Error("BILLING_QUOTE_CREATION_DISABLED");
 if(environment!==asaasEnvironment())throw Error("BILLING_QUOTE_SCOPE");
 const accountId=await accountContext(db,environment,true);
 const scope:Scope={storeId:shop,actorId:actor.id,provider:{environment,accountId}};
 let operationId=quoteIdentity(body.operationId);
 let quoteId:string|undefined;
 const identity=typeof body.billingName==="string"&&typeof body.cpfCnpj==="string"
   ?{name:body.billingName,cpfCnpj:body.cpfCnpj,email:actor.email}:undefined;
 if(identity&&!validBillingIdentity(identity))throw Error("BILLING_QUOTE_IDENTITY");
 if(accept){
   quoteId=quoteIdentity(body.quoteId);
   if(body.confirmed!==true||typeof body.priceVersion!=="string"||body.priceVersion.length>80||
     typeof body.expectedTotalCents!=="number"||!Number.isSafeInteger(body.expectedTotalCents)||
     body.expectedTotalCents<1||body.expectedTotalCents>2147483647)throw Error("BILLING_QUOTE_INVALID");
   const accepted=await db.rpc("commercial_accept_quote",{...scopeArgs(scope,operationId),
     p_quote:quoteId,p_price_version:body.priceVersion,p_expected_cents:body.expectedTotalCents,p_at:new Date().toISOString()});
   if(accepted.error||accepted.data?.quoteId!==quoteId)throw Error("BILLING_QUOTE_UNAVAILABLE");
   operationId=quoteIdentity(accepted.data.operationId);
 }
 const persisted=await db.rpc("commercial_read_operation",scopeArgs(scope,operationId));
 if(persisted.error||!persisted.data?.intent)throw Error("BILLING_QUOTE_UNAVAILABLE");
 const intent=persisted.data.intent as Intent;
 if(intent.operationId!==operationId||intent.storeId!==shop||intent.actorId!==actor.id||
   intent.provider?.environment!==environment||intent.provider?.accountId!==accountId||
   (quoteId!==undefined&&intent.quoteId!==quoteId))throw Error("BILLING_QUOTE_SCOPE");
 const gateway=createCommercialBillingGateway(db,identity);
 const recovered=await gateway.recover(intent);
 const result=recovered??(accept?await gateway.prepare(intent):{operationId,state:"reconciling" as const});
 const pix=result.state==="pending"?await loadQuotePix(db,await targetFor(db,intent,false)):null;
 return {...result,pix};
}
