import {billingControls} from "../platform-subscription/billing-durable-policy.ts";
import {upgradeErrorMessage} from "../platform-subscription/personalized-pricing/upgrade-errors";
import type {SupabaseClient,User} from "@supabase/supabase-js";
import {adminDb,asaas,asaasEnvironment,settle,type Charge} from "../../lib/asaas.server";
import {assertBillingEnvironment} from "../platform-subscription/billing-environment.server";
import {schedulePaidUpgrade} from "../platform-subscription/personalized-pricing/paid-upgrade.server";
import {bootstrapOwnerMatches} from "./bootstrap-auth.server";
import {platformOperation} from "./platform-operations.server";
import {fullPixRefundEligible} from "./refund-policy";
import type {AdvancedOperation,DeletePreview} from "./operations-contracts";
const reply=(data:object,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
export async function advancedControl(scoped:SupabaseClient,user:User,input:AdvancedOperation){
 if(input.op==="platform_status"||input.op==="storage_inventory")return platformOperation(scoped,input.op,input.op==="storage_inventory"?input.cursor:undefined);
 const owner=bootstrapOwnerMatches(process.env.PLATFORM_BOOTSTRAP_EMAIL,user.email,!!user.email_confirmed_at);
 const refundsEnabled=process.env.KATALU_CONTROL_REFUNDS_ENABLED==="true";
 if(input.op==="owner_status")return reply({owner,refundsEnabled:owner&&refundsEnabled});
 // The account management API already verified the Control gate. Privilege elevation and provider mutations require the configured owner.
 if(input.op!=="delete_with_store"&&!owner)return reply({message:"Somente o responsável principal pode executar esta operação."},403);
 const db=adminDb();
 if(input.op==="grant_admin"||input.op==="revoke_admin"){
  if(input.target===user.id)return reply({message:"A conta responsável não pode alterar o próprio acesso."},409);
  const {data,error}=await db.auth.admin.getUserById(input.target);
  if(error||!data.user)return reply({message:"Conta não localizada."},404);
  if(bootstrapOwnerMatches(process.env.PLATFORM_BOOTSTRAP_EMAIL,data.user.email,!!data.user.email_confirmed_at))return reply({message:"A conta responsável está protegida."},409);
  const result=await db.rpc("control_change_admin",{actor:user.id,target:input.target,grant_access:input.op==="grant_admin",reason:input.reason});
  if(result.error)return reply({message:"Não foi possível alterar o acesso. Use uma conta confirmada, exclusiva da administração e sem bloqueio."},409);
  return reply({message:"Permissão atualizada. As sessões anteriores foram encerradas."});
 }
 if(input.op==="delete_with_store"){
  const account=await db.auth.admin.getUserById(input.target);
  if(account.error||!account.data.user||account.data.user.email!==input.email)return reply({message:"Confirme o e-mail exato do usuário."},409);
  const preview=await scoped.rpc("control_delete_preview",{target:input.target});
  const state=preview.data as DeletePreview|null;
  if(preview.error||!state?.allowed||state.store_id!==input.shop)return reply({message:"A exclusão está bloqueada por vínculos. Consulte a prévia atualizada."},409);
  const start=await scoped.rpc("control_account_log",{target:input.target,operation:"delete",reason:input.reason,outcome:"requested"});
  if(start.error)return reply({message:"Auditoria indisponível."},503);
  const revoked=await scoped.rpc("control_account_security",{target:input.target,operation:"revoke_sessions",reason:input.reason});
  if(revoked.error)return reply({message:"Não foi possível encerrar as sessões."},409);
  const removed=await scoped.rpc("control_delete_empty_store",{target:input.target,shop:input.shop,reason:input.reason});
  if(removed.error){await scoped.rpc("control_account_log",{target:input.target,operation:"delete",reason:input.reason,outcome:"failed"});return reply({message:"A loja não foi excluída. Verifique os vínculos."},409);}
  const deleted=await db.auth.admin.deleteUser(input.target,false);
  await scoped.rpc("control_account_log",{target:input.target,operation:"delete",reason:input.reason,outcome:deleted.error?"failed":"completed"});
  return deleted.error?reply({message:"A loja vazia foi removida, mas a conta ainda existe. Atualize a lista antes de tentar excluir a conta sem loja."},409):reply({message:"Loja vazia e conta excluídas."});
 }
 if(input.op==="schedule_upgrade"){
  const {data:store,error}=await db.from("stores").select("id,owner_id,suspended_at").eq("id",input.shop).maybeSingle();
  if(error||!store||store.suspended_at)return reply({message:"Loja não elegível."},409);
  const audit=await scoped.rpc("control_account_log",{target:store.id,operation:"edit_store",reason:"Upgrade: "+input.reason.slice(0,290),outcome:"requested"});
  if(audit.error)return reply({message:"Auditoria indisponível."},503);
  try{
   const result=await schedulePaidUpgrade(db,store.id,store.owner_id,{...input,confirmed:true});
   const log=await scoped.rpc("control_account_log",{target:store.id,operation:"edit_store",reason:"Upgrade: "+input.reason.slice(0,290),outcome:"completed"});
   return log.error?reply({message:"Upgrade agendado; auditoria final não confirmada. Consulte o contrato antes de repetir."},503):reply({...result,message:"Upgrade agendado para a próxima cobrança confirmada."});
  }catch(cause){
   await scoped.rpc("control_account_log",{target:store.id,operation:"edit_store",reason:"Upgrade: "+input.reason.slice(0,290),outcome:"failed"});
   return reply({message:upgradeErrorMessage(cause)},409);
  }
 }
 // Refunds never update a local charge until the official provider returns REFUNDED.
 if(input.op==="refund"||input.op==="refund_status"){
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
    const updated=await db.rpc("control_refund_update",{actor:user.id,payment:input.payment,new_state:"confirmed"});
    if(updated.error)return reply({message:"Estorno conciliado, mas o histórico não foi confirmado."},503);
   }
   return reply({state:remote.status==="REFUNDED"?"confirmed":state.data??null,status:remote.status,message:remote.status==="REFUNDED"?"Estorno confirmado no Asaas.":state.data?"Solicitação registrada. Consulte o processamento no Asaas.":"Nenhum estorno solicitado por aqui."});
  }
  if(input.confirmation!==input.payment||local.status!=="paid"||local.amount_cents!==input.expectedAmountCents)return reply({message:"Confirme a cobrança e o valor original."},409);
  const history=await asaas<unknown>(path+"/refunds");
  if(!fullPixRefundEligible(remote,local.amount_cents,history))return reply({message:"Somente Pix integral recebido e sem estornos anteriores ou splits é elegível."},409);
  const reserved=await db.rpc("control_refund_reserve",{actor:user.id,payment:input.payment,shop:local.store_id,amount:local.amount_cents,reason:input.reason});
  if(reserved.error||reserved.data!==true)return reply({message:"Já existe uma tentativa ou a cobrança mudou. Consulte o estado; não reenvie o estorno."},409);
  try{
   await asaas(path+"/refund",{method:"POST",body:JSON.stringify({value:local.amount_cents/100,description:input.reason})});
   const verifiedAt=new Date().toISOString();
   const verified=await asaas<Charge>(path);
   if(verified.id!==input.payment||verified.subscription!==contract.provider_id)throw Error("REFERENCIA");
   if(verified.status==="REFUNDED")await settle("control-refund:"+verified.id+":REFUNDED",verified,verifiedAt);
   const updated=await db.rpc("control_refund_update",{actor:user.id,payment:input.payment,new_state:verified.status==="REFUNDED"?"confirmed":"submitted"});
   if(updated.error)throw Error("AUDITORIA");
   return reply({state:verified.status==="REFUNDED"?"confirmed":"submitted",message:verified.status==="REFUNDED"?"Estorno confirmado e conciliado.":"Estorno enviado ao Asaas. Aguarde a confirmação."});
  }catch{
   await db.rpc("control_refund_update",{actor:user.id,payment:input.payment,new_state:"uncertain"});
   return reply({message:"Resultado do estorno não confirmado. A tentativa está bloqueada contra reenvio; consulte o Asaas."},409);
  }
 }
 return reply({message:"Operação não reconhecida."},400);
}
