import { enqueueObservationIfDurable } from "../platform-subscription/billing-observation.server.ts";
import { billingControls } from "../platform-subscription/billing-durable-policy.ts";
import type {SupabaseClient} from "@supabase/supabase-js";
import {adminDb,asaas,asaasEnvironment,type Charge} from "../../lib/asaas.server.ts";
import {assertBillingEnvironment} from "../platform-subscription/billing-environment.server.ts";
import {saoPauloDate} from "../platform-subscription/access-status.ts";
import {pixExpiresAt,type PixPayment} from "../platform-subscription/pix-payment.ts";
import {uuid} from "./contracts.ts";
import {centsFromAsaas} from "../platform-subscription/asaas-snapshot.ts";
type Topup={id:string;store_id:string;amount_cents:number;customer_ref:string;provider_environment:string;provider_id:string|null;attempted_at:string|null;state:string};
type PixCharge=Charge & {customer?:string;externalReference?:string;deleted?:boolean};
const reference=(id:string)=>"katalu-ai-"+id;
function verify(charge:PixCharge,row:Topup){
 if(!/^pay_[a-zA-Z0-9_]+$/.test(charge.id)||charge.subscription||charge.billingType!=="PIX"||charge.externalReference!==reference(row.id)||charge.customer!==row.customer_ref||(charge.currency!==undefined&&charge.currency!=="BRL")||centsFromAsaas(charge.value)!==row.amount_cents||(row.provider_id&&row.provider_id!==charge.id))throw Error("AI_TOPUP_MISMATCH");
}
async function observe(db:SupabaseClient,row:Topup,charge:PixCharge){
 verify(charge,row);
 const env=asaasEnvironment();if(row.provider_environment!==env)throw Error("AI_TOPUP_MISMATCH");
 if(await enqueueObservationIfDurable(db,env,charge.id)){
   const {data,error}=await db.from("ai_topups").select("state").eq("id",row.id).eq("store_id",row.store_id).eq("provider_environment",env).single();
   if(error||!data)throw Error("AI_RECONCILE");
   return String(data.state);
 }
 const status=charge.deleted===true?"DELETED":charge.status;
 if(!["PENDING","OVERDUE","AWAITING_RISK_ANALYSIS","CONFIRMED","RECEIVED","DELETED","REFUNDED","REFUND_REQUESTED","REFUND_IN_PROGRESS","PARTIALLY_REFUNDED","CHARGEBACK_REQUESTED","CHARGEBACK_DISPUTE","AWAITING_CHARGEBACK_REVERSAL"].includes(status))throw Error("AI_TOPUP_STATUS_REVIEW");
 const {data,error}=await db.rpc("ai_observe_topup",{topup:row.id,payment:charge.id,customer:charge.customer,cents:row.amount_cents,environment:env,provider_status:charge.deleted===true?"DELETED":charge.status});
 if(error)throw error;
 if(!["pending","received","canceled","review"].includes(String(data)))throw Error("AI_TOPUP_STATUS_REVIEW");
 if(status==="RECEIVED"&&data!=="received"&&data!=="review")throw Error("AI_TOPUP_STATUS_REVIEW");
 return String(data);
}
async function findExisting(row:Topup):Promise<PixCharge|null>{
 if(row.provider_id)return asaas<PixCharge>("/payments/"+encodeURIComponent(row.provider_id));
 const found=await asaas<{data:PixCharge[];hasMore?:boolean}>("/payments?externalReference="+encodeURIComponent(reference(row.id))+"&customer="+encodeURIComponent(row.customer_ref)+"&limit=100");
 if(found.hasMore!==false||!Array.isArray(found.data)||found.data.length>1)throw Error("AI_RECONCILE");
 return found.data[0]??null;
}
async function findOrCreate(db:SupabaseClient,row:Topup){
 const existing=await findExisting(row);
 if(existing)return existing;
 if(!billingControls().newContracts)throw Error("AI_TOPUP_UNAVAILABLE");
 const {data:claim,error}=await db.from("ai_topups").update({attempted_at:new Date().toISOString()}).eq("id",row.id).eq("store_id",row.store_id).is("attempted_at",null).is("provider_id",null).eq("state","creating").select("id").maybeSingle();
 if(error||!claim)throw Error("AI_RECONCILE");
 // Ambiguous POST stays claimed. Subsequent calls search by reference only.
 return asaas<PixCharge>("/payments",{method:"POST",body:JSON.stringify({customer:row.customer_ref,billingType:"PIX",value:row.amount_cents/100,dueDate:saoPauloDate(),externalReference:reference(row.id),description:"Recarga de créditos Katálu IA"})});
}
/** Resume the exact reserved recarga; never call ai_prepare_topup for a different operation. */
export async function processReservedTopup(db:SupabaseClient,shop:string,id:string,allowCreation:boolean){
 const environment=asaasEnvironment();await assertBillingEnvironment(db,environment);
 const {data,error}=await db.from("ai_topups").select("*").eq("id",id).eq("store_id",shop).eq("provider_environment",environment).single();
 if(error||!data)throw Error("AI_TOPUP_NOT_FOUND");
 const row=data as Topup;
 const payer=await asaas<{id:string;externalReference?:string}>("/customers/"+encodeURIComponent(row.customer_ref));
 if(payer.id!==row.customer_ref||payer.externalReference!==shop)throw Error("AI_CUSTOMER");
 const charge=allowCreation?await findOrCreate(db,row):await findExisting(row);
 if(!charge)return false;
 await observe(db,row,charge);
 return true;
}
async function loadQr(charge:PixCharge,row:Topup):Promise<PixPayment>{
 verify(charge,row);
 if(!["PENDING","OVERDUE"].includes(charge.status))throw Error("AI_RECONCILE");
 const qr=await asaas<Pick<PixPayment,"encodedImage"|"payload"|"expirationDate">>("/payments/"+charge.id+"/pixQrCode");
 if(typeof qr.encodedImage!=="string"||qr.encodedImage.length>500000||!/^iVBORw0KGgo[A-Za-z0-9+/]+=*$/.test(qr.encodedImage)||typeof qr.payload!=="string"||qr.payload.length>4096||!qr.payload.startsWith("000201")||typeof qr.expirationDate!=="string"||!(pixExpiresAt(qr.expirationDate)>Date.now()))throw Error("AI_QR");
 return {id:charge.id,amountCents:row.amount_cents,dueOn:charge.dueDate,...qr};
}
export async function topupStart(db:SupabaseClient,shop:string,actor:string,cents:number){
 const env=asaasEnvironment();await assertBillingEnvironment(db,env);
 const {data,error}=await db.rpc("ai_prepare_topup",{shop,actor,cents,environment:env});if(error)throw error;
 const row=data as Topup;
 if(row.amount_cents!==cents)throw Error("AI_RECONCILE");
 const customer=await asaas<{id:string;externalReference?:string}>("/customers/"+encodeURIComponent(row.customer_ref));
 if(customer.id!==row.customer_ref||customer.externalReference!==shop)throw Error("AI_CUSTOMER");
 const charge=await findOrCreate(db,row);
 const state=await observe(db,row,charge);
 return {id:row.id,amount_cents:row.amount_cents,state,pix:["creating","pending"].includes(state)&&["PENDING","OVERDUE"].includes(charge.status)?await loadQr(charge,row):null};
}
export async function topupStatus(db:SupabaseClient,shop:string,id:string){
 const env=asaasEnvironment();await assertBillingEnvironment(db,env);
 const {data,error}=await db.from("ai_topups").select("*").eq("store_id",shop).eq("id",id).maybeSingle();
 if(error||!data)throw Error("AI_TOPUP_NOT_FOUND");
 const row=data as Topup;if(row.provider_environment!==env)throw Error("AI_TOPUP_MISMATCH");
 const charge=row.provider_id||row.attempted_at?await findExisting(row):null;
 if(!charge)return {id,amount_cents:row.amount_cents,state:row.state,pix:null};
 const state=await observe(db,row,charge);
 return {id,amount_cents:row.amount_cents,state,pix:["creating","pending"].includes(state)&&["PENDING","OVERDUE"].includes(charge.status)?await loadQr(charge,row):null};
}
export async function handleAITopup(charge:PixCharge){
 const ref=charge.externalReference;
 if(typeof ref!=="string"||!ref.startsWith("katalu-ai-"))return false;
 const parsed=uuid.safeParse(ref.slice("katalu-ai-".length));if(!parsed.success)throw Error("AI_TOPUP_MISMATCH");
 const db=adminDb();await assertBillingEnvironment(db,asaasEnvironment());
 const {data,error}=await db.from("ai_topups").select("*").eq("id",parsed.data).maybeSingle();
 if(error||!data)throw Error("AI_TOPUP_NOT_FOUND");
 const state=await observe(db,data as Topup,charge);
 if(state==="review")throw Error("AI_TOPUP_STATUS_REVIEW");
 return true;
}

/** Reconcile existing payments only. Never POST or release an ambiguous creation claim. */
export async function reconcileAITopups(db:SupabaseClient,environment:"sandbox"|"production"){
 await assertBillingEnvironment(db,environment);
 const {data,error}=await db.from("ai_topups").select("id,store_id,amount_cents,customer_ref,provider_environment,provider_id,attempted_at,state,updated_at")
  .eq("provider_environment",environment).in("state",["creating","pending","received","review","canceled"])
  .or("attempted_at.not.is.null,provider_id.not.is.null").order("updated_at").order("id").limit(10);
 if(error)throw error;
 const results=await Promise.allSettled((data??[]).map(async raw=>{
  const row=raw as Topup&{updated_at:string};
  try{
   const charge=await findExisting(row);
   if(!charge)throw Error("AI_RECONCILE");
   const state=await observe(db,row,charge);
   if(state==="review")throw Error("AI_TOPUP_STATUS_REVIEW");
  }finally{
   // Rotate even a failed item; never overwrite a concurrent observation or financial state.
   const {error:touchError}=await db.from("ai_topups").update({updated_at:new Date().toISOString()})
    .eq("id",row.id).eq("store_id",row.store_id).eq("provider_environment",environment).eq("updated_at",row.updated_at);
   if(touchError)throw Error("AI_RECONCILE_CURSOR");
  }
 }));
 return results.filter(r=>r.status==="rejected").length;
}
