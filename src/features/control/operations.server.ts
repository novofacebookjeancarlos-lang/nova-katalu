import type {SupabaseClient} from "@supabase/supabase-js";
import type {VerifiedControlSession} from "./admin-session.server";
import {bootstrapOwnerMatches} from "./bootstrap-auth.server";
import {platformOperation} from "./platform-operations.server";
import type {AdvancedOperation} from "./operations-contracts";
import {changeAdministrator,deleteEmptyStore} from "./account-administration.server";
import {scheduleControlUpgrade,controlRefund} from "./financial-administration.server";
const reply=(data:object,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
/** Transport dispatch: validated admin proof and ownership are required before invoking any adapter. */
export async function advancedControl(scoped:SupabaseClient,session:VerifiedControlSession,input:AdvancedOperation){
 const {user}=session;
 if(input.op==="financial_overview"||input.op==="canonical_invoices"){
  const result=input.op==="financial_overview"?await scoped.rpc("billing_finance_overview_v3"):
    await scoped.rpc("billing_canonical_invoices",{p_store:input.store,p_limit:input.limit,p_offset:input.offset});
  if(result.error||result.data==null)return reply({message:"Financeiro em conciliação."},503);
  return reply(input.op==="financial_overview"?{finance:result.data}:{invoices:result.data});
 }
 if(input.op==="platform_status"||input.op==="storage_inventory")return platformOperation(scoped,input.op,input.op==="storage_inventory"?input.cursor:undefined);
 const owner=bootstrapOwnerMatches(process.env.PLATFORM_BOOTSTRAP_EMAIL,user.email,!!user.email_confirmed_at);
 const refundsEnabled=process.env.KATALU_CONTROL_REFUNDS_ENABLED==="true";
 if(input.op==="owner_status")return reply({owner,refundsEnabled:owner&&refundsEnabled});
 if(input.op!=="delete_with_store"&&!owner)return reply({message:"Somente o responsável principal pode executar esta operação."},403);
 switch(input.op){
 case "grant_admin":case "revoke_admin":return changeAdministrator(session,input);
 case "delete_with_store":return deleteEmptyStore(scoped,session,input);
 case "schedule_upgrade":return scheduleControlUpgrade(session,input);
 case "refund":case "refund_status":return controlRefund(scoped,session,input,refundsEnabled);
 }
}
