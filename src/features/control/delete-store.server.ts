import type {SupabaseClient,User} from "@supabase/supabase-js";
import {asaas,asaasEnvironment,type Charge} from "../../lib/asaas.server";
import {assertBillingEnvironment} from "../platform-subscription/billing-environment.server";
import type {AdvancedOperation} from "./operations-contracts";

type Contract={id:string;kind:string;store_id:string;provider_id:string|null;customer_ref:string|null;provider_environment:string};
type Remote={id:string;customer:string;externalReference:string;deleted?:boolean};
type Requester=<T>(path:string,init?:RequestInit)=>Promise<T>;
type Input=Extract<AdvancedOperation,{op:"delete_with_store"}>;
const reply=(message:string,status=200)=>Response.json({message},{status,headers:{"Cache-Control":"private, no-store"}});

export async function cancelUnpaidContract(contract:Contract,request:Requester){
 const provider=contract.provider_id;
 if(!provider)return;
 if(!/^sub_[a-zA-Z0-9_]+$/.test(provider)||!contract.customer_ref)throw Error("Referência inválida.");
 const reference=contract.kind==="plan"?"vitrina-"+contract.store_id:"katalu-upgrade-"+contract.id;
 const params=new URLSearchParams({customer:contract.customer_ref,externalReference:reference,includeDeleted:"true",limit:"100"});
 const list=async()=>{
  const page=await request<{data:Remote[];hasMore:boolean}>("/subscriptions?"+params);
  if(!Array.isArray(page.data)||page.hasMore!==false||page.data.length!==1)throw Error("Assinatura em conciliação.");
  const item=page.data[0];
  if(item.id!==provider||item.customer!==contract.customer_ref||item.externalReference!==reference)throw Error("Assinatura divergente.");
  return item;
 };
 async function verifyInvoices(after:boolean){
  let offset=0;
  for(let i=0;i<100;i++){
   const page=await request<{data:Charge[];hasMore:boolean}>(`/subscriptions/${provider}/payments?limit=100&offset=${offset}`);
   if(!Array.isArray(page.data)||typeof page.hasMore!=="boolean"||(page.hasMore&&!page.data.length))throw Error("Cobranças em conciliação.");
   if(page.data.some(c=>c.subscription!==provider||!(after?["DELETED"]:["PENDING","OVERDUE","DELETED"]).includes(c.status)))throw Error("Cobrança exige conciliação.");
   if(!page.hasMore)return;
   offset+=page.data.length;
  }
  throw Error("Histórico incompleto.");
 }
 const remote=await list();
 if(!remote.deleted){
  await verifyInvoices(false);
  const result=await request<{id:string;deleted:boolean}>("/subscriptions/"+provider,{method:"DELETE"});
  if(result.id!==provider||result.deleted!==true)throw Error("Cancelamento não confirmado.");
 }
 if((await list()).deleted!==true)throw Error("Cancelamento não confirmado.");
 await verifyInvoices(true);
}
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
