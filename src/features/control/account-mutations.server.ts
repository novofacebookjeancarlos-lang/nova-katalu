import type {VerifiedControlSession} from "./admin-session.server";
import {auditAccountOutcome} from "./audit-outcome.server";
import type { SupabaseClient } from "@supabase/supabase-js";
import {adminDb} from "../../lib/asaas.server";
import type {AccountOperation} from "./accounts-contracts";
import {controlReply as reply} from "./response.server";
type AccountMutation=Exclude<AccountOperation,{op:"payment"|"reconcile_payment"|"sandbox_status"|"sandbox_confirm"}>;
export async function mutateAccount(scoped:SupabaseClient,session:VerifiedControlSession,op:AccountMutation){
 const db=adminDb();
  const target="target" in op?op.target:null;
  if(target){
   const check=await scoped.rpc("control_assert_account",{target,require_no_store:op.op==="delete"});
   if(check.error||check.data!==true)return reply({message:op.op==="delete"?"A exclusão exige uma conta sem loja vinculada e que não seja administradora.":"Conta protegida ou não encontrada."},409);
   const lookup=await db.auth.admin.getUserById(target);
   if(lookup.error||!lookup.data.user)return reply({message:"Conta não encontrada."},404);
   const bannedUntil=(lookup.data.user as {banned_until?:string}).banned_until;
   if(op.op==="edit_email"&&bannedUntil&&new Date(bannedUntil)>new Date())return reply({message:"Reative a conta antes de trocar seu e-mail."},409);
  }
  const log=(outcome:"requested"|"completed"|"failed",id:string|null=target)=>auditAccountOutcome(db,session,{target:id,operation:op.op,reason:op.reason,outcome});
  if((await log("requested")).error)return reply({message:"Não foi possível registrar a ação."},503);
  const security=async(operation:"suspend"|"reactivate"|"revoke_sessions",id:string)=>{
   const {error}=await scoped.rpc("control_account_security",{target:id,operation,reason:op.reason});
   if(error)throw Error("SECURITY");
  };
  let affected=target;
  try{
   // Recheck live authorization before crossing into the Auth admin API.
   const proof=await scoped.rpc("control_verified_admin_session");
   if(proof.error||proof.data!==true){await log("failed");return reply({message:"Sessão administrativa encerrada. Entre novamente."},403);}
   if(target){const check=await scoped.rpc("control_assert_account",{target,require_no_store:op.op==="delete"});if(check.error||check.data!==true){await log("failed");return reply({message:"A conta mudou ou está protegida. Atualize antes de repetir."},409);}}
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

}
