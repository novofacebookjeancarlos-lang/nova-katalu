import {auditAccountOutcome} from "./audit-outcome.server";
import type {SupabaseClient} from "@supabase/supabase-js";
import type {VerifiedControlSession} from "./admin-session.server";
import type {AdvancedOperation,DeletePreview} from "./operations-contracts";
import {bootstrapOwnerMatches} from "./bootstrap-auth.server";
import {adminDb} from "../../lib/asaas.server";
const reply=(data:object,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
export async function changeAdministrator(session:VerifiedControlSession,input:Extract<AdvancedOperation,{op:"grant_admin"|"revoke_admin"}>){
 const {user,sessionId,expiresAt}=session;
 const proof={actor:user.id,session_id:sessionId,token_exp:expiresAt};
 const db=adminDb();
  if(input.target===user.id)return reply({message:"A conta responsável não pode alterar o próprio acesso."},409);
  const {data,error}=await db.auth.admin.getUserById(input.target);
  if(error||!data.user)return reply({message:"Conta não localizada."},404);
  if(bootstrapOwnerMatches(process.env.PLATFORM_BOOTSTRAP_EMAIL,data.user.email,!!data.user.email_confirmed_at))return reply({message:"A conta responsável está protegida."},409);
  const result=await db.rpc("control_change_admin_verified",{...proof,target:input.target,grant_access:input.op==="grant_admin",reason:input.reason});
  if(result.error)return reply({message:"Não foi possível alterar o acesso. Use uma conta confirmada, exclusiva da administração e sem bloqueio."},409);
  return reply({message:"Permissão atualizada. As sessões anteriores foram encerradas."});
}
export async function deleteEmptyStore(scoped:SupabaseClient,session:VerifiedControlSession,input:Extract<AdvancedOperation,{op:"delete_with_store"}>){
 const db=adminDb();
  const account=await db.auth.admin.getUserById(input.target);
  if(account.error||!account.data.user||account.data.user.email!==input.email)return reply({message:"Confirme o e-mail exato do usuário."},409);
  const preview=await scoped.rpc("control_delete_preview",{target:input.target});
  const state=preview.data as DeletePreview|null;
  if(preview.error||!state?.allowed||state.store_id!==input.shop)return reply({message:"A exclusão está bloqueada por vínculos. Consulte a prévia atualizada."},409);
  const start=await auditAccountOutcome(db,session,{target:input.target,operation:"delete",reason:input.reason,outcome:"requested"});
  if(start.error)return reply({message:"Auditoria indisponível."},503);
  const revoked=await scoped.rpc("control_account_security",{target:input.target,operation:"revoke_sessions",reason:input.reason});
  if(revoked.error){await auditAccountOutcome(db,session,{target:input.target,operation:"delete",reason:input.reason,outcome:"failed"});return reply({message:"Não foi possível encerrar as sessões."},409);}
  const removed=await scoped.rpc("control_delete_empty_store",{target:input.target,shop:input.shop,reason:input.reason});
  if(removed.error){await auditAccountOutcome(db,session,{target:input.target,operation:"delete",reason:input.reason,outcome:"failed"});return reply({message:"A loja não foi excluída. Verifique os vínculos."},409);}
  const deleted=await db.auth.admin.deleteUser(input.target,false);
  const finalAudit=await auditAccountOutcome(db,session,{target:input.target,operation:"delete",reason:input.reason,outcome:deleted.error?"failed":"completed"});
  if(finalAudit.error)return reply({message:"Resultado da exclusão não registrado na auditoria final. Atualize a lista antes de repetir."},503);
  return deleted.error?reply({message:"A loja vazia foi removida, mas a conta ainda existe. Atualize a lista antes de tentar excluir a conta sem loja."},409):reply({message:"Loja vazia e conta excluídas."});
}
