import type {VerifiedControlSession} from "./admin-session.server";
import {auditAccountOutcome} from "./audit-outcome.server";
import type { SupabaseClient } from "@supabase/supabase-js";
import {billingControls} from "../platform-subscription/billing-durable-policy.ts";
import {trackAsaasRetry} from "../platform-subscription/reconciliation-tracking.server";
import {adminDb,asaas,asaasEnvironment,mapStatus,settle,type Charge} from "../../lib/asaas.server";
import {assertBillingEnvironment} from "../platform-subscription/billing-environment.server";
import type {AccountOperation} from "./accounts-contracts";
import {controlReply as reply} from "./response.server";
export async function controlPayment(scoped:SupabaseClient,session:VerifiedControlSession,op:Extract<AccountOperation,{op:"payment"|"reconcile_payment"}>){
 const db=adminDb();
   const {data:local,error:localError}=await db.from("billing_charges").select("provider_payment_id,store_id,entitlement_id,status").eq("provider_payment_id",op.payment).maybeSingle();
   if(localError||!local)return reply({message:"Cobrança não localizada."},404);
   const {data:contract,error:contractError}=await db.from("subscriptions").select("provider_id,provider_environment").eq("id",local.entitlement_id).eq("store_id",local.store_id).maybeSingle();
   if(contractError||!contract?.provider_id||contract.provider_environment!==asaasEnvironment())return reply({message:"Cobrança sem vínculo ou de outro ambiente."},409);
   await assertBillingEnvironment(db,asaasEnvironment());
   const observedAt=new Date().toISOString();
   const payment=await asaas<Charge>(`/payments/${encodeURIComponent(op.payment)}`);
   if(payment.id!==local.provider_payment_id||payment.subscription!==contract.provider_id)return reply({message:"Vínculo da cobrança divergente."},409);
   let reconciliation:"queued"|"applied"|undefined;
   if(op.op==="reconcile_payment"){
    if(billingControls().configurationPresent||billingControls().admit){
     const requested=await scoped.rpc("billing_control_request_observation",{p_payment:payment.id,p_reason:op.reason});
     if(requested.error||typeof requested.data!=="string")return reply({message:"Não foi possível registrar a conciliação. Confira o acesso administrativo e tente novamente."},409);
     reconciliation="queued";
    }else{
    if(!mapStatus(payment.status))return reply({message:"O status no Asaas precisa de revisão antes de conciliar."},409);
    const audit=await auditAccountOutcome(db,session,{target:local.store_id,operation:op.op,reason:op.reason,outcome:"requested"});
    if(audit.error)return reply({message:"Não foi possível registrar a operação."},503);
    try{await settle(`control:${payment.id}:${payment.status}`,payment,observedAt);}
    catch{await auditAccountOutcome(db,session,{target:local.store_id,operation:op.op,reason:op.reason,outcome:"failed"});return reply({message:"Não foi possível conciliar. Consulte o Asaas."},409);}
    await trackAsaasRetry(payment.id,observedAt,true);
    const done=await auditAccountOutcome(db,session,{target:local.store_id,operation:op.op,reason:op.reason,outcome:"completed"});
    if(done.error)return reply({message:"Consulta aplicada; registro final da auditoria não confirmado."},503);
    reconciliation="applied";
    }
   }
   let invoiceUrl:string|undefined;
   try{const url=new URL(payment.invoiceUrl??"");if(url.protocol==="https:"&&(url.hostname==="asaas.com"||url.hostname.endsWith(".asaas.com")))invoiceUrl=url.href;}catch{}
   return reply({payment:{status:payment.status,value:payment.value,dueDate:payment.dueDate,billingType:payment.billingType,invoiceUrl},reconciliation},reconciliation==="queued"?202:200);

}
