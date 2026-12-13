import {auditAccountOutcome} from "./audit-outcome.server";
import type {SupabaseClient} from "@supabase/supabase-js";
import type {VerifiedControlSession} from "./admin-session.server";
import type {AdvancedOperation} from "./operations-contracts";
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
