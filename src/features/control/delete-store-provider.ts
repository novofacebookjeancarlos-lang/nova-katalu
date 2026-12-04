import type {Charge} from "../../lib/asaas.server.ts";
export type Contract={id:string;kind:string;store_id:string;provider_id:string|null;customer_ref:string|null;provider_environment:string};
type Remote={id:string;customer:string;externalReference:string;deleted?:boolean};
type Requester=<T>(path:string,init?:RequestInit)=>Promise<T>;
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
