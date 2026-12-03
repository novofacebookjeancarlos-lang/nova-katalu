import type {SupabaseClient,User} from "@supabase/supabase-js";
import {asaas,asaasEnvironment} from "../../lib/asaas.server";
import {assertBillingEnvironment} from "../platform-subscription/billing-environment.server";
import type {AdvancedOperation} from "./operations-contracts";

import {cancelUnpaidContract,type Contract} from "./delete-store-provider";
type Input=Extract<AdvancedOperation,{op:"delete_with_store"}>;
const reply=(message:string,status=200)=>Response.json({message},{status,headers:{"Cache-Control":"private, no-store"}});

export async function deleteLinkedStore(scoped:SupabaseClient,db:SupabaseClient,user:User,input:Input){
 const account=await db.auth.admin.getUserById(input.target);
 if(account.error||account.data.user?.email!==input.email)return reply("Confirme o e-mail exato do usuário.",409);
 const check=await scoped.rpc("control_assert_account",{target:input.target,require_no_store:false});
 if(check.error||check.data!==true)return reply("Conta protegida ou não encontrada.",403);
 const log=(outcome:"requested"|"failed"|"completed")=>scoped.rpc("control_account_log",{target:input.target,operation:"delete",reason:input.reason,outcome});
 if((await log("requested")).error)return reply("Auditoria indisponível.",503);
 const args={p_actor:user.id,p_target:input.target,p_shop:input.shop};
 try{
  const prepared=await db.rpc("control_prepare_store_deletion",{...args,p_reason:input.reason});
  if(prepared.error||!Array.isArray(prepared.data))throw Error("Exclusão exige conciliação financeira ou integração externa.");
  const contracts=prepared.data as Contract[];
  if(contracts.some(c=>c.store_id!==input.shop))throw Error("Vínculo divergente.");
  const revoked=await scoped.rpc("control_account_security",{target:input.target,operation:"suspend",reason:input.reason});
  if(revoked.error)throw Error("Não foi possível encerrar as sessões.");
  const banned=await db.auth.admin.updateUserById(input.target,{ban_duration:"876000h"});
  if(banned.error)throw Error("Não foi possível bloquear a autenticação.");
  const canceled:string[]=[];
  if(contracts.some(c=>c.provider_id)){
   const environment=asaasEnvironment();
   await assertBillingEnvironment(db,environment);
   if(contracts.some(c=>c.provider_id&&c.provider_environment!==environment))throw Error("Assinatura de outro ambiente.");
   for(const c of contracts){
    if(!c.provider_id)continue;
    await cancelUnpaidContract(c,asaas);
    canceled.push(c.provider_id);
   }
  }
  const removed=await db.rpc("control_finish_store_deletion",{...args,p_canceled:canceled});
  if(removed.error)throw Error("Limpeza em conciliação; os dados não foram removidos.");
  const deleted=await db.auth.admin.deleteUser(input.target,false);
  if(deleted.error)throw Error("Loja removida; atualize a lista e exclua a conta sem loja.");
  if((await log("completed")).error)return reply("Exclusão realizada; registro final da auditoria não confirmado.",503);
  return reply("Loja e conta excluídas.");
 }catch(cause){
  await log("failed");
  return reply(cause instanceof Error?cause.message:"Exclusão em conciliação.",409);
 }
}
