import type {VerifiedControlSession} from "./admin-session.server";
import type { SupabaseClient } from "@supabase/supabase-js";
import {adminDb,asaas,asaasEnvironment,type Charge} from "../../lib/asaas.server";
import {accountContext} from "../platform-subscription/billing-durable-queue.server.ts";
import {normalizePayment} from "../platform-subscription/asaas-verified-payment.ts";
import {assertBillingEnvironment} from "../platform-subscription/billing-environment.server";
import type {AccountOperation} from "./accounts-contracts";
import {controlReply as reply} from "./response.server";
export async function controlPayment(scoped:SupabaseClient,_session:VerifiedControlSession,op:Extract<AccountOperation,{op:"payment"|"reconcile_payment"}>){
 const db=adminDb();
   const identity=await scoped.rpc("billing_control_payment_identity",{p_payment:op.payment});
   if(identity.error||!identity.data)return reply({message:"Cobrança canônica não localizada."},404);
   const local=identity.data as {storeId:string;amountCents:number;customerId:string;subscriptionId:string|null;reference:string|null;status:string;environment:string;dueOn:string};
   const environment=asaasEnvironment();
   if(local.environment!==environment)return reply({message:"Cobrança de outro ambiente."},409);
   await assertBillingEnvironment(db,environment);
   await accountContext(db,environment,true);
   if(op.op==="reconcile_payment"){
     const requested=await scoped.rpc("billing_control_request_observation",{p_payment:op.payment,p_reason:op.reason});
     if(requested.error||typeof requested.data!=="string")return reply({message:"Não foi possível registrar a conciliação."},409);
     return reply({reconciliation:"queued",jobId:requested.data},202);
   }
   const payment=await asaas<Charge>("/payments/"+encodeURIComponent(op.payment));
   const verified=normalizePayment(payment,op.payment,new Date().toISOString());
   if(verified.customer!==local.customerId||verified.subscription!==local.subscriptionId||
      (local.reference!==null&&verified.externalReference!==local.reference)||
      verified.originalAmountCents!==local.amountCents||verified.dueDate!==local.dueOn)
     return reply({message:"Vínculo da cobrança divergente."},409);
   let invoiceUrl:string|undefined;
   try{const url=new URL(payment.invoiceUrl??"");if(url.protocol==="https:"&&(url.hostname==="asaas.com"||url.hostname.endsWith(".asaas.com")))invoiceUrl=url.href;}catch{}
   return reply({payment:{status:payment.status,value:payment.value,dueDate:payment.dueDate,billingType:payment.billingType,invoiceUrl}},200);

}
