import {upgradeReference} from "./upgrade-provider.server.ts";
import {centsFromAsaas} from "./asaas-snapshot.ts";

export type Contract={id:string;store_id:string;customer_ref:string;provider_id:string;monthly_cents:number};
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
    item.externalReference!==upgradeReference(contract.id)||centsFromAsaas(item.value)!==contract.monthly_cents)
      throw new Error("Assinatura divergente.");
  if(item.deleted===true)return "already_deleted" as const; // Durable confirmation also requires a prior persisted readiness record.
  await beforeDelete();
  const result=await request<{id:string;deleted:boolean}>(`/subscriptions/${contract.provider_id}`,{method:"DELETE"});
  if(result.id!==contract.provider_id||result.deleted!==true)throw new Error("Exclusão ainda não confirmada.");
  return "deleted" as const;
}
