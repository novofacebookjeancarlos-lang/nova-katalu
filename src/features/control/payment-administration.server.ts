import type {VerifiedControlSession} from "./admin-session.server";
import type { SupabaseClient } from "@supabase/supabase-js";
import {adminDb,asaas,asaasEnvironment,type Charge} from "../../lib/asaas.server";
import {assertBillingEnvironment} from "../platform-subscription/billing-environment.server";
import type {AccountOperation} from "./accounts-contracts";
import {controlReply as reply} from "./response.server";
export async function controlPayment(scoped:SupabaseClient,_session:VerifiedControlSession,op:Extract<AccountOperation,{op:"payment"|"reconcile_payment"}>){
 const db=adminDb();
   const {data:local,error:localError}=await db.from("billing_charges").select("provider_payment_id,store_id,entitlement_id,status").eq("provider_payment_id",op.payment).maybeSingle();
   if(localError||!local)return reply({message:"Cobrança não localizada."},404);
   const {data:contract,error:contractError}=await db.from("subscriptions").select("provider_id,provider_environment").eq("id",local.entitlement_id).eq("store_id",local.store_id).maybeSingle();
   if(contractError||!contract?.provider_id||contract.provider_environment!==asaasEnvironment())return reply({message:"Cobrança sem vínculo ou de outro ambiente."},409);
   await assertBillingEnvironment(db,asaasEnvironment());
   if(op.op==="reconcile_payment"){
     const requested=await scoped.rpc("billing_control_request_observation",{p_payment:local.provider_payment_id,p_reason:op.reason});
     if(requested.error||typeof requested.data!=="string")return reply({message:"Não foi possível registrar a conciliação. Confira o acesso administrativo e tente novamente."},409);
     return reply({reconciliation:"queued",jobId:requested.data},202);
   }
   const payment=await asaas<Charge>(`/payments/${encodeURIComponent(op.payment)}`);
   if(payment.id!==local.provider_payment_id||payment.subscription!==contract.provider_id)return reply({message:"Vínculo da cobrança divergente."},409);
   let invoiceUrl:string|undefined;
   try{const url=new URL(payment.invoiceUrl??"");if(url.protocol==="https:"&&(url.hostname==="asaas.com"||url.hostname.endsWith(".asaas.com")))invoiceUrl=url.href;}catch{}
   return reply({payment:{status:payment.status,value:payment.value,dueDate:payment.dueDate,billingType:payment.billingType,invoiceUrl}},200);

}
