import {fullPixRefundEligible} from "./refund-policy.ts";
import {accountContext} from "../platform-subscription/billing-durable-queue.server.ts";
import {enqueueObservationIfDurable} from "../platform-subscription/billing-observation.server.ts";
import {normalizePayment} from "../platform-subscription/asaas-verified-payment.ts";
import type {SupabaseClient} from "@supabase/supabase-js";
import type {VerifiedControlSession} from "./admin-session.server";
import {adminDb,asaas,asaasEnvironment,type Charge} from "../../lib/asaas.server";
import {assertBillingEnvironment} from "../platform-subscription/billing-environment.server";
import type {AdvancedOperation} from "./operations-contracts";
const reply=(data:object,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
/** Old Control personalized-tier scheduling is retired. Only a consolidated
 * quote and next-cycle activation via Roberto may change recurring rights. */
export async function scheduleControlUpgrade(_session:VerifiedControlSession,
 _input:Extract<AdvancedOperation,{op:"schedule_upgrade"}>){
 return reply({message:"Upgrade por tabela antiga encerrado. Utilize a cotação consolidada de /api/commercial."},410);
}
export async function controlRefund(scoped:SupabaseClient,session:VerifiedControlSession,input:Extract<AdvancedOperation,{op:"refund"|"refund_status"}>,refundsEnabled:boolean){
 const {user,sessionId,expiresAt}=session;
 const proof={actor:user.id,session_id:sessionId,token_exp:expiresAt};
 const db=adminDb(),environment=asaasEnvironment();
 if(input.op==="refund"&&(!refundsEnabled||process.env.BILLING_CANONICAL_BUNDLE_ENABLED!=="true"))return reply({message:"Estorno direto desabilitado até homologação financeira."},409);
 const identity=await scoped.rpc("billing_control_payment_identity",{p_payment:input.payment});
 if(identity.error||!identity.data)return reply({message:"Cobrança canônica não localizada."},404);
 const local=identity.data as {storeId:string;amountCents:number;customerId:string;subscriptionId:string|null;reference:string|null;status:string;environment:string;dueOn:string};
 if(local.environment!==environment)return reply({message:"Cobrança de outro ambiente."},409);
 await assertBillingEnvironment(db,environment);
 await accountContext(db,environment,true);
 const path="/payments/"+encodeURIComponent(input.payment);
 const remote=await asaas<Charge&{split?:unknown}>(path);
 const verified=normalizePayment(remote,input.payment,new Date().toISOString());
 if(verified.customer!==local.customerId||verified.subscription!==local.subscriptionId||
   (local.reference!==null&&verified.externalReference!==local.reference)||
   verified.amountCents!==local.amountCents||verified.originalAmountCents!==local.amountCents||verified.dueDate!==local.dueOn)
  return reply({message:"Referência da cobrança divergente."},409);
 const state=await scoped.rpc("control_refund_state",{payment:input.payment});
 if(state.error)return reply({message:"Consulta de estorno indisponível."},503);
 if(input.op==="refund_status"||state.data){
  if(verified.status==="REFUNDED"||verified.refundItems.length>0)await enqueueObservationIfDurable(db,environment,input.payment);
  const applied=await scoped.rpc("billing_control_refund_applied",{p_payment:input.payment});
  if(applied.error)return reply({message:"Conciliação indisponível."},503);
  return reply({state:applied.data===true?"confirmed":state.data??null,status:verified.status,
   message:applied.data===true?"Estorno confirmado pela conciliação financeira.":"Nenhum novo estorno será emitido; consulte o estado da conciliação."},applied.data===true?200:202);
 }
 if(input.confirmation!==input.payment||input.expectedAmountCents!==local.amountCents||local.status!=="paid")return reply({message:"Confirmação ou valor divergente."},409);
 const history=await asaas<unknown>(path+"/refunds");
 if(!fullPixRefundEligible(remote,local.amountCents,history)||verified.refundItems.length>0)return reply({message:"Cobrança não elegível para estorno integral automático."},409);
 const reserved=await db.rpc("control_refund_reserve_verified",{...proof,payment:input.payment,shop:local.storeId,amount:local.amountCents,reason:input.reason});
 if(reserved.error||reserved.data!==true)return reply({state:"uncertain",message:"Estorno já reservado ou não autorizado. Consulte a conciliação."},409);
 let nextState:"submitted"|"uncertain"="submitted";
 try{
  // Exactly one POST after the persistent reservation. Its response is not a
  // settlement; only the fenced observation can confirm the refund.
  await asaas(path+"/refund",{method:"POST",body:JSON.stringify({value:local.amountCents/100,description:"Estorno solicitado pelo Control Katáluu"})});
 }catch{nextState="uncertain";}
 await db.rpc("control_refund_update_verified",{...proof,payment:input.payment,new_state:nextState});
 await enqueueObservationIfDurable(db,environment,input.payment);
 return reply({state:nextState,message:nextState==="submitted"?"Estorno solicitado. Aguardando confirmação financeira.":"Resultado incerto. Não repita; a cobrança está em conciliação."},202);
}
