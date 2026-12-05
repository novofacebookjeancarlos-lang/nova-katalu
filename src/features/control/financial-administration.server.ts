import {billingControls} from "../platform-subscription/billing-durable-policy.ts";
import type {SupabaseClient} from "@supabase/supabase-js";
import type {VerifiedControlSession} from "./admin-session.server";
import {adminDb,asaas,asaasEnvironment,settle,type Charge} from "../../lib/asaas.server";
import {assertBillingEnvironment} from "../platform-subscription/billing-environment.server";
import {fullPixRefundEligible} from "./refund-policy";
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
 const db=adminDb();
 // Refunds never update a local charge until the official provider returns REFUNDED.
  const durable=billingControls().configurationPresent||billingControls().admit;
  if(input.op==="refund"&&durable)return reply({message:"Estorno direto em homologação. Solicite no Asaas e acompanhe a conciliação."},409);
  if(input.op==="refund"&&!refundsEnabled)return reply({message:"Estorno direto ainda não está habilitado neste ambiente. Use o Asaas."},409);
  const {data:local,error}=await db.from("billing_charges").select("provider_payment_id,store_id,entitlement_id,amount_cents,status").eq("provider_payment_id",input.payment).maybeSingle();
  if(error||!local)return reply({message:"Cobrança não localizada."},404);
  const {data:contract,error:contractError}=await db.from("subscriptions").select("provider_id,provider_environment").eq("id",local.entitlement_id).eq("store_id",local.store_id).maybeSingle();
  if(contractError||!contract?.provider_id||contract.provider_environment!==asaasEnvironment())return reply({message:"Cobrança de outro ambiente ou sem contrato."},409);
  await assertBillingEnvironment(db,asaasEnvironment());
  const path="/payments/"+encodeURIComponent(input.payment);
  const observedAt=new Date().toISOString();
  const remote=await asaas<Charge&{split?:unknown}>(path);
  if(remote.id!==input.payment||remote.subscription!==contract.provider_id)return reply({message:"Referência de cobrança divergente."},409);
  if(input.op==="refund_status"){
   const state=await scoped.rpc("control_refund_state",{payment:input.payment});
   if(state.error)return reply({message:"Consulta indisponível."},503);
   if(remote.status==="REFUNDED"){
    await settle("control-refund:"+remote.id+":REFUNDED",remote,observedAt);
    if(durable){
     const applied=await scoped.rpc("billing_control_refund_applied",{p_payment:remote.id});
     if(applied.error||applied.data!==true)return reply({state:state.data??null,status:remote.status,message:"Estorno informado pelo Asaas. Conciliação registrada; aguardando confirmação financeira."},202);
    }
    const updated=await db.rpc("control_refund_update_verified",{...proof,payment:input.payment,new_state:"confirmed"});
    if(updated.error)return reply({message:"Estorno conciliado, mas o histórico não foi confirmado."},503);
   }
   return reply({state:remote.status==="REFUNDED"?"confirmed":state.data??null,status:remote.status,message:remote.status==="REFUNDED"?"Estorno confirmado no Asaas.":state.data?"Solicitação registrada. Consulte o processamento no Asaas.":"Nenhum estorno solicitado por aqui."});
  }
  if(input.confirmation!==input.payment||local.status!=="paid"||local.amount_cents!==input.expectedAmountCents)return reply({message:"Confirme a cobrança e o valor original."},409);
  const history=await asaas<unknown>(path+"/refunds");
  if(!fullPixRefundEligible(remote,local.amount_cents,history))return reply({message:"Somente Pix integral recebido e sem estornos anteriores ou splits é elegível."},409);
  const reserved=await db.rpc("control_refund_reserve_verified",{...proof,payment:input.payment,shop:local.store_id,amount:local.amount_cents,reason:input.reason});
  if(reserved.error||reserved.data!==true)return reply({message:"Já existe uma tentativa ou a cobrança mudou. Consulte o estado; não reenvie o estorno."},409);
  try{
   await asaas(path+"/refund",{method:"POST",body:JSON.stringify({value:local.amount_cents/100,description:input.reason})});
   const verifiedAt=new Date().toISOString();
   const verified=await asaas<Charge>(path);
   if(verified.id!==input.payment||verified.subscription!==contract.provider_id)throw Error("REFERENCIA");
   if(verified.status==="REFUNDED")await settle("control-refund:"+verified.id+":REFUNDED",verified,verifiedAt);
   const updated=await db.rpc("control_refund_update_verified",{...proof,payment:input.payment,new_state:verified.status==="REFUNDED"?"confirmed":"submitted"});
   if(updated.error)throw Error("AUDITORIA");
   return reply({state:verified.status==="REFUNDED"?"confirmed":"submitted",message:verified.status==="REFUNDED"?"Estorno confirmado e conciliado.":"Estorno enviado ao Asaas. Aguarde a confirmação."});
  }catch{
   await db.rpc("control_refund_update_verified",{...proof,payment:input.payment,new_state:"uncertain"});
   return reply({message:"Resultado do estorno não confirmado. A tentativa está bloqueada contra reenvio; consulte o Asaas."},409);
  }
}
