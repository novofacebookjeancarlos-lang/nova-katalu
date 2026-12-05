import { enqueueObservationIfDurable } from "../platform-subscription/billing-observation.server.ts";
import { billingControls } from "../platform-subscription/billing-durable-policy.ts";
import type {SupabaseClient} from "@supabase/supabase-js";
import {asaas,asaasEnvironment,type Charge} from "../../lib/asaas.server.ts";
import {assertBillingEnvironment} from "../platform-subscription/billing-environment.server.ts";
import {accountContext} from "../platform-subscription/billing-durable-queue.server.ts";
import {saoPauloDate} from "../platform-subscription/access-status.ts";
import {validPixQr,type PixPayment} from "../platform-subscription/pix-payment.ts";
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
 await enqueueObservationIfDurable(db,env,charge.id);
 const {data,error}=await db.from("ai_topups").select("state").eq("id",row.id).eq("store_id",row.store_id).eq("provider_environment",env).single();
 if(error||!data)throw Error("AI_RECONCILE");
 return String(data.state);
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
async function verifyTopupPayer(row: Topup) {
 const customer=await asaas<{id:string;externalReference?:string}>("/customers/"+encodeURIComponent(row.customer_ref));
 if(customer.id!==row.customer_ref||customer.externalReference!==row.store_id)throw Error("AI_CUSTOMER");
}

/** Resume the exact reserved recarga; never call ai_prepare_topup for a different operation. */
export async function processReservedTopup(db:SupabaseClient,shop:string,id:string,allowCreation:boolean){
 const environment=asaasEnvironment();await accountContext(db,environment,true);
 const {data,error}=await db.from("ai_topups").select("*").eq("id",id).eq("store_id",shop).eq("provider_environment",environment).single();
 if(error||!data)throw Error("AI_TOPUP_NOT_FOUND");
 const row=data as Topup;
 await verifyTopupPayer(row);
 const charge=allowCreation?await findOrCreate(db,row):await findExisting(row);
 if(!charge)return false;
 await observe(db,row,charge);
 return true;
}
async function loadQr(charge:PixCharge,row:Topup):Promise<PixPayment>{
 verify(charge,row);
 if(!["PENDING","OVERDUE"].includes(charge.status))throw Error("AI_RECONCILE");
 const qr=await asaas<Pick<PixPayment,"encodedImage"|"payload"|"expirationDate">>("/payments/"+charge.id+"/pixQrCode");
 if(!validPixQr(qr))throw Error("AI_QR");
 return {id:charge.id,amountCents:row.amount_cents,dueOn:charge.dueDate,...qr};
}
async function topupResult(db: SupabaseClient,row: Topup,charge: PixCharge) {
 const state=await observe(db,row,charge);
 const pix=["creating","pending"].includes(state)&&["PENDING","OVERDUE"].includes(charge.status)?await loadQr(charge,row):null;
 return {id:row.id,amount_cents:row.amount_cents,state,pix};
}
export async function topupStart(db:SupabaseClient,shop:string,actor:string,cents:number){
 const env=asaasEnvironment();await accountContext(db,env,true);
 const {data,error}=await db.rpc("ai_prepare_topup",{shop,actor,cents,environment:env});if(error)throw error;
 const row=data as Topup;
 if(row.amount_cents!==cents)throw Error("AI_RECONCILE");
 await verifyTopupPayer(row);
 const charge=await findOrCreate(db,row);
 return topupResult(db,row,charge);
}
export async function topupStatus(db:SupabaseClient,shop:string,id:string){
 const env=asaasEnvironment();await assertBillingEnvironment(db,env);
 const {data,error}=await db.from("ai_topups").select("*").eq("store_id",shop).eq("id",id).maybeSingle();
 if(error||!data)throw Error("AI_TOPUP_NOT_FOUND");
 const row=data as Topup;if(row.provider_environment!==env)throw Error("AI_TOPUP_MISMATCH");
 const charge=row.provider_id||row.attempted_at?await findExisting(row):null;
 if(!charge)return {id,amount_cents:row.amount_cents,state:row.state,pix:null};
 return topupResult(db,row,charge);
}
