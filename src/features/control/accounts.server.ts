import {billingControls} from "../platform-subscription/billing-durable-policy.ts";
import {trackAsaasRetry} from "../platform-subscription/reconciliation-tracking.server";
import {adminDb,asaas,asaasEnvironment,mapStatus,settle,type Charge} from "../../lib/asaas.server";
import {publicDb} from "../../lib/supabase";
import {assertBillingEnvironment} from "../platform-subscription/billing-environment.server";
import {accountOperation} from "./accounts-contracts";
import {advancedOperation} from "./operations-contracts";
import {advancedControl} from "./operations.server";
const reply=(data:object,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
export async function controlAccounts(request:Request){
 const token=request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];
 if(!token)return reply({message:"Entre no Control novamente."},401);
 const scoped=publicDb(token);
 if(!scoped)return reply({message:"Banco indisponível."},503);
 try{
  const {data:{user},error}=await scoped.auth.getUser(token);
  const role=await scoped.rpc("is_platform_admin");
  if(error||!user?.email_confirmed_at||role.error||role.data!==true)return reply({message:"Acesso administrativo não autorizado."},403);
  const body=await request.json().catch(()=>null);
  const advanced=advancedOperation.safeParse(body);
  if(advanced.success)return await advancedControl(scoped,user,advanced.data);
  const input=accountOperation.safeParse(body);
  if(!input.success)return reply({message:"Confira os dados, o motivo e a senha mínima de 12 caracteres."},400);
  const op=input.data,db=adminDb();
  if(op.op==="payment"||op.op==="reconcile_payment"){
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
    const audit=await scoped.rpc("control_account_log",{target:local.store_id,operation:op.op,reason:op.reason,outcome:"requested"});
    if(audit.error)return reply({message:"Não foi possível registrar a operação."},503);
    try{await settle(`control:${payment.id}:${payment.status}`,payment,observedAt);}
    catch{await scoped.rpc("control_account_log",{target:local.store_id,operation:op.op,reason:op.reason,outcome:"failed"});return reply({message:"Não foi possível conciliar. Consulte o Asaas."},409);}
    await trackAsaasRetry(payment.id,observedAt,true);
    const done=await scoped.rpc("control_account_log",{target:local.store_id,operation:op.op,reason:op.reason,outcome:"completed"});
    if(done.error)return reply({message:"Consulta aplicada; registro final da auditoria não confirmado."},503);
    reconciliation="applied";
    }
   }
   let invoiceUrl:string|undefined;
   try{const url=new URL(payment.invoiceUrl??"");if(url.protocol==="https:"&&(url.hostname==="asaas.com"||url.hostname.endsWith(".asaas.com")))invoiceUrl=url.href;}catch{}
   return reply({payment:{status:payment.status,value:payment.value,dueDate:payment.dueDate,billingType:payment.billingType,invoiceUrl},reconciliation},reconciliation==="queued"?202:200);
  }
  const target="target" in op?op.target:null;
  if(target){
   const check=await scoped.rpc("control_assert_account",{target,require_no_store:op.op==="delete"});
   if(check.error||check.data!==true)return reply({message:op.op==="delete"?"A exclusão exige uma conta sem loja vinculada e que não seja administradora.":"Conta protegida ou não encontrada."},409);
   const lookup=await db.auth.admin.getUserById(target);
   if(lookup.error||!lookup.data.user)return reply({message:"Conta não encontrada."},404);
   const bannedUntil=(lookup.data.user as {banned_until?:string}).banned_until;
   if(op.op==="edit_email"&&bannedUntil&&new Date(bannedUntil)>new Date())return reply({message:"Reative a conta antes de trocar seu e-mail."},409);
  }
  const log=(outcome:"requested"|"completed"|"failed",id:string|null=target)=>scoped.rpc("control_account_log",{target:id,operation:op.op,reason:op.reason,outcome});
  if((await log("requested")).error)return reply({message:"Não foi possível registrar a ação."},503);
  const security=async(operation:"suspend"|"reactivate"|"revoke_sessions",id:string)=>{
   const {error}=await scoped.rpc("control_account_security",{target:id,operation,reason:op.reason});
   if(error)throw Error("SECURITY");
  };
  let affected=target;
  try{
   if(op.op==="invite"){
    const {data,error}=await db.auth.admin.inviteUserByEmail(op.email,{redirectTo:"https://kataluu.com.br/onboarding"});
    if(error||!data.user)throw Error("INVITE");affected=data.user.id;
   }else if(op.op==="suspend"){
    await security("suspend",op.target);
    const {error}=await db.auth.admin.updateUserById(op.target,{ban_duration:"876000h"});
    if(error){await log("failed");return reply({message:"A conta está bloqueada no banco, mas a suspensão no Auth não foi confirmada. Repita a suspensão."},409);}
   }else if(op.op==="reactivate"){
    const {error}=await db.auth.admin.updateUserById(op.target,{ban_duration:"none"});
    if(error)throw Error("AUTH");
    await security("reactivate",op.target);
   }else if(op.op==="revoke_sessions"){
    await security("revoke_sessions",op.target);
   }else if(op.op==="delete"){
    await security("revoke_sessions",op.target);
    const {error}=await db.auth.admin.deleteUser(op.target,false);
    if(error)throw Error("DELETE");
   }else{
    const attrs=op.op==="edit_name"?{user_metadata:{full_name:op.name}}:op.op==="edit_email"?{email:op.email}:{password:op.password};
    const {error}=await db.auth.admin.updateUserById(op.target,attrs);
    if(error)throw Error("UPDATE");
    if(op.op!=="edit_name")await security("revoke_sessions",op.target);
   }
  }catch{
   await log("failed",affected);
   return reply({message:op.op==="delete"?"Não foi possível excluir. Existem vínculos protegidos ou a conta mudou. Nenhum histórico financeiro foi removido.":"Não foi possível concluir a operação. Atualize os dados e confira a situação antes de repetir."},409);
  }
  const done=await log("completed",affected);
  return done.error?reply({message:"A ação foi executada, mas a auditoria final não foi confirmada. Atualize antes de repetir."},503):reply({message:"Alteração concluída e registrada."});
 }catch{return reply({message:"Serviço administrativo indisponível. Tente novamente."},503);}
}
