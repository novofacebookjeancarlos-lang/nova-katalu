import { asaas, asaasEnvironment, settle, type AsaasEnvironment, type Charge } from "../../lib/asaas.server.ts";
import { upgradeReference } from "./upgrade-provider.server.ts";
import type { SupabaseClient } from "@supabase/supabase-js";
import { assertBillingEnvironment } from "./billing-environment.server.ts";
import { billingControls, canReconcileUpgradeCancellations } from "./billing-durable-policy.ts";

type Contract={id:string;store_id:string;customer_ref:string;provider_id:string;monthly_cents:number};
type Remote={id:string;customer:string;externalReference:string;value:number;deleted?:boolean};
type Requester=<T>(path:string,init?:RequestInit)=>Promise<T>;

/** Look up by verified reference including deleted records. A missing record is not proof. */
export async function cancelVerifiedProvider(contract:Contract, request:Requester, beforeDelete:()=>Promise<void>){
  if(!/^sub_[a-zA-Z0-9_]+$/.test(contract.provider_id))throw new Error("Assinatura inválida.");
  const query=new URLSearchParams({customer:contract.customer_ref,externalReference:upgradeReference(contract.id),includeDeleted:"true",limit:"100"});
  const page=await request<{data:Remote[];hasMore:boolean}>(`/subscriptions?${query}`);
  if(!Array.isArray(page.data)||page.hasMore!==false||page.data.length!==1)throw new Error("Cancelamento em conciliação.");
  const item=page.data[0];
  if(item.id!==contract.provider_id||item.customer!==contract.customer_ref||
    item.externalReference!==upgradeReference(contract.id)||Math.round(item.value*100)!==contract.monthly_cents)
      throw new Error("Assinatura divergente.");
  if(item.deleted===true)return;
  await beforeDelete();
  const result=await request<{id:string;deleted:boolean}>(`/subscriptions/${contract.provider_id}`,{method:"DELETE"});
  if(result.id!==contract.provider_id||result.deleted!==true)throw new Error("Exclusão ainda não confirmada.");
}
export async function processUpgradeCancellation(db:SupabaseClient,contract:Contract){
  const environment=asaasEnvironment();
  if(!canReconcileUpgradeCancellations(environment))throw Error("Cancelamento não homologado neste ambiente.");
  await assertBillingEnvironment(db,environment);
  // Legacy cancellation requires synchronous observations; do not DELETE before fenced reconciliation is proven.
  if(billingControls().configurationPresent||billingControls().admit)throw Error("Cancelamento em homologação financeira.");
  await cancelVerifiedProvider(contract,asaas,async()=>{
    let offset=0;
    for(let i=0;i<100;i++){
      const observedAt=new Date().toISOString();
      const page=await asaas<{data:Charge[];hasMore:boolean}>(`/subscriptions/${contract.provider_id}/payments?limit=100&offset=${offset}`);
      if(!Array.isArray(page.data)||typeof page.hasMore!=="boolean"||(page.hasMore&&!page.data.length))throw new Error("Faturas inconclusivas.");
      for(const charge of page.data){
        if(charge.subscription!==contract.provider_id)throw new Error("Fatura divergente.");
        await settle(`cancel-snapshot:${charge.id}:${charge.status}`,charge,observedAt);
      }
      if(!page.hasMore)return;
      offset+=page.data.length;
    }
    throw new Error("Faturas em conciliação.");
  });
  const {error}=await db.rpc("confirm_upgrade_cancellation",{contract:contract.id,provider:contract.provider_id});
  if(error)throw error;
  // Payment deletion events remain authoritative; do not manufacture canceled invoices.
}
export async function reconcileUpgradeCancellations(db:SupabaseClient,environment:AsaasEnvironment=asaasEnvironment()){
  if(environment!==asaasEnvironment()||!canReconcileUpgradeCancellations(environment))throw Error("Cancelamento não homologado neste ambiente.");
  await assertBillingEnvironment(db,environment);
  const {data,error}=await db.from("subscriptions").select("id,store_id,customer_ref,provider_id,monthly_cents")
    .eq("provider_environment",environment).neq("kind","plan")
    .not("cancellation_requested_at","is",null).is("cancellation_confirmed_at",null)
    .order("id").limit(50);
  if(error)throw error;
  let failures=0;
  for(const row of data??[]){try{await processUpgradeCancellation(db,row as Contract);}catch{failures++;}}
  return failures;
}
