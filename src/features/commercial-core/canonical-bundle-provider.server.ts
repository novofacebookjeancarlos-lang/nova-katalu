import type { SupabaseClient } from "@supabase/supabase-js";
import { asaas, settle, type Charge, type AsaasEnvironment } from "../../lib/asaas.server.ts";
import { accountContext } from "../platform-subscription/billing-durable-queue.server.ts";
import { billingControls, canCreateCommercialQuote } from "../platform-subscription/billing-durable-policy.ts";
import { getOrCreateAsaasCustomer, recoverAsaasCustomer } from "../platform-subscription/asaas-customer.server.ts";
import { ensurePlanProvider } from "./plan-provider.server.ts";
import { centsFromAsaas } from "../platform-subscription/asaas-snapshot.ts";
import { assertCompleteInvoicePage } from "../platform-subscription/asaas-verified-payment.ts";
import { enqueueObservationIfDurable } from "../platform-subscription/billing-observation.server.ts";
import { validBillingIdentity, type BillingIdentity } from "../platform-subscription/billing-document.ts";
import { validPixQr, type PixPayment } from "./pix-payment.ts";

const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
type Requester=typeof asaas;
type PixIntent={customer:string;reference:string;amountCents:number;dueOn:string};
type Target={operationId:string;storeId:string;environment:AsaasEnvironment;accountId:string;kind:"initial"|"proportional"|"scheduled";state:string;amountCents:number;dueOn:string;renewalOn:string|null;reference:string;reserved:boolean;paymentId:string|null;attemptedAt:string|null;validUntil:string;contract:{id:string;provider_id:string|null;customer_ref:string|null;monthly_cents:number;first_due_on:string|null}};

type BundleScope={p_store:string;p_actor:string;p_environment:AsaasEnvironment;p_account:string;p_operation:string};

function checkPix(p:Charge,intent:PixIntent){
 if(!/^pay_[a-zA-Z0-9_]+$/.test(p.id)||p.deleted||p.subscription!=null||p.customer!==intent.customer||p.externalReference!==intent.reference||p.billingType!=="PIX"||p.dueDate!==intent.dueOn||centsFromAsaas(p.value)!==intent.amountCents)throw Error("BILLING_IDENTITY_MISMATCH");
 return p;
}
/** Search exact operation reference before any POST. An uncertain POST never
 * releases the SQL claim; subsequent requests only discover the original. */
export async function issueProportionalPix(request:Requester,intent:PixIntent,claim:()=>Promise<boolean>,create:boolean,knownId:string|null=null){
 if(!/^cus_[a-zA-Z0-9_]+$/.test(intent.customer)||!/^katalu-commercial-[0-9a-f-]{36}$/.test(intent.reference)||!Number.isSafeInteger(intent.amountCents)||intent.amountCents<500||!/^\d{4}-\d{2}-\d{2}$/.test(intent.dueOn))throw Error("BILLING_PIX_INTENT");
 if(knownId){
  if(!/^pay_[a-zA-Z0-9_]+$/.test(knownId))throw Error("BILLING_IDENTITY_MISMATCH");
  const p=checkPix(await request<Charge>("/payments/"+knownId),intent);
  if(p.id!==knownId)throw Error("BILLING_IDENTITY_MISMATCH");return p;
 }
 const found=await request<{data:Charge[];hasMore:boolean}>("/payments?customer="+encodeURIComponent(intent.customer)+"&externalReference="+encodeURIComponent(intent.reference)+"&limit=100");
 if(!Array.isArray(found.data)||found.hasMore!==false||found.data.length>1)throw Error("BILLING_PIX_AMBIGUOUS");
 if(found.data.length===1)return checkPix(found.data[0],intent);
 if(!create||!await claim())return null;
 const created=checkPix(await request<Charge>("/payments",{method:"POST",body:JSON.stringify({customer:intent.customer,billingType:"PIX",value:intent.amountCents/100,dueDate:intent.dueOn,externalReference:intent.reference,description:"Adicionais Katáluu"})}),intent);
 return checkPix(await request<Charge>("/payments/"+created.id),intent);
}
async function qr(payment:Charge):Promise<PixPayment|null>{
 if(payment.status!=="PENDING"&&payment.status!=="OVERDUE")return null;
 const result=await asaas<unknown>("/payments/"+encodeURIComponent(payment.id)+"/pixQrCode");
 if(!validPixQr(result))throw Error("BILLING_PIX_QR_INVALID");
 return {id:payment.id,amountCents:centsFromAsaas(payment.value),dueOn:payment.dueDate,encodedImage:result.encodedImage,payload:result.payload,expirationDate:result.expirationDate};
}
async function resolveInitialPix(db:SupabaseClient,t:Target,args:BundleScope,identity:BillingIdentity,create:boolean){
   const shop=args.p_store;
   const existing=await recoverAsaasCustomer(db,shop);
   if(!existing&&(!create||!validBillingIdentity(identity)))throw Error("BILLING_BUNDLE_PAYER");
   const reserve=async(stage:"customer"|"subscription",customer?:string)=>{
    if(!create)return false;
    const {data,error}=await db.rpc("billing_claim_initial_bundle",{
     ...args,p_stage:stage,p_customer:customer??null,
    });
    if(error)throw Error("BILLING_BUNDLE_CLAIM");
    return data===true;
   };
   const deps={
    asaas,settle,
    getCustomer:async()=>existing??getOrCreateAsaasCustomer(db,shop,identity,()=>reserve("customer")),
    reserveSubscription:(customer:string)=>reserve("subscription",customer),
   };
   const result=await ensurePlanProvider(db,shop,t.contract,identity,t.dueOn,undefined,deps);
   const customer=existing??await recoverAsaasCustomer(db,shop);
   assertCompleteInvoicePage(result.payments,result.hasMore,result.provider,customer);
   const matching=result.payments.filter(p=>p.dueDate===t.dueOn&&!p.deleted&&p.status!=="DELETED");
   if(matching.length>1)throw Error("BILLING_BUNDLE_MULTIPLE_INVOICES");
   const payment=matching[0]??null;
   if(payment&&(payment.billingType!=="PIX"||centsFromAsaas(payment.value)!==t.amountCents))throw Error("BILLING_BUNDLE_AMOUNT");
   return payment;
}

export async function startCanonicalBundle(db:SupabaseClient,environment:AsaasEnvironment,shop:string,actor:{id:string;email:string},body:Record<string,unknown>,automaticTrial=false){
 const create=body.action==="payBundle";
 if(!create&&body.action!=="recoverBundle")throw Error("BILLING_BUNDLE_ACTION");
 if(typeof body.operationId!=="string"||!uuid.test(body.operationId))throw Error("BILLING_BUNDLE_OPERATION");
 if(create&&!canCreateCommercialQuote(environment))throw Error("BILLING_QUOTE_CREATION_DISABLED");
 const account=await accountContext(db,environment,true);
 const args={p_store:shop,p_actor:actor.id,p_environment:environment,p_account:account,p_operation:body.operationId};
 const read=async(allocate:boolean)=>{
  const {data,error}=await db.rpc("billing_trial_bundle_target",{...args,p_allocate:allocate,p_automatic:automaticTrial});
  if(error||!data)throw Error("BILLING_BUNDLE_UNAVAILABLE");
  const t=data as Target;
  if(t.operationId!==args.p_operation||t.storeId!==shop||t.environment!==environment||t.accountId!==account||t.reference!=="katalu-commercial-"+t.operationId)throw Error("BILLING_BUNDLE_SCOPE");
  return t;
 };
 let t=await read(false);
 if(t.state==="confirmed")return {operationId:t.operationId,state:"confirmed",pix:null};
 if(t.kind==="scheduled")return {operationId:t.operationId,state:"scheduled",renewalOn:t.renewalOn,pix:null};
 if(!t.reserved&&create)t=await read(true);
 if(!t.reserved)return {operationId:t.operationId,state:"reserved",pix:null};
 let payment:Charge|null=null;
 try{
  if(t.kind==="proportional"){
   const customer=t.contract.customer_ref;
   if(!customer)throw Error("BILLING_BUNDLE_PAYER");
   const remote=await asaas<{id:string;externalReference:string}>("/customers/"+encodeURIComponent(customer));
   if(remote.id!==customer||remote.externalReference!==shop)throw Error("BILLING_BUNDLE_PAYER");
   payment=await issueProportionalPix(asaas,{customer,reference:t.reference,amountCents:t.amountCents,dueOn:t.dueOn},async()=>{
    const {data,error}=await db.rpc("billing_claim_bundle_pix",args);if(error)throw Error("BILLING_BUNDLE_CLAIM");return data===true;
   },create&&billingControls().newContracts,t.paymentId);
  }else{
   const identity={name:typeof body.billingName==="string"?body.billingName:"",cpfCnpj:typeof body.cpfCnpj==="string"?body.cpfCnpj:"",email:actor.email};
   payment=await resolveInitialPix(db,t,args,identity,create);
  }
  if(payment)await enqueueObservationIfDurable(db,environment,payment.id);
  const fresh=await read(false);
  return {operationId:t.operationId,state:fresh.state==="confirmed"?"confirmed":"pending",pix:payment&&!automaticTrial?await qr(payment):null};
 }catch{
  return {operationId:t.operationId,state:"reconciling",pix:null};
 }
}
