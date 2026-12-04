import { asaas, asaasEnvironment, settle, type AsaasEnvironment, type Charge } from "../../lib/asaas.server.ts";
import { upgradeReference } from "./upgrade-provider.server.ts";
import type { SupabaseClient } from "@supabase/supabase-js";
import { assertBillingEnvironment } from "./billing-environment.server.ts";
import { accountContext } from "./billing-durable-queue.server.ts";
import { enqueueObservationIfDurable } from "./billing-observation.server.ts";
import { normalizePayment } from "./asaas-verified-payment.ts";
import { centsFromAsaas } from "./asaas-snapshot.ts";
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
    item.externalReference!==upgradeReference(contract.id)||centsFromAsaas(item.value)!==contract.monthly_cents)
      throw new Error("Assinatura divergente.");
  if(item.deleted===true)return; // Durable confirmation also requires a prior persisted readiness record.
  await beforeDelete();
  const result=await request<{id:string;deleted:boolean}>(`/subscriptions/${contract.provider_id}`,{method:"DELETE"});
  if(result.id!==contract.provider_id||result.deleted!==true)throw new Error("Exclusão ainda não confirmada.");
}
export async function requestUpgradeCancellation(db:SupabaseClient,contract:Contract){
 const environment=asaasEnvironment();await assertBillingEnvironment(db,environment);
 if(!canReconcileUpgradeCancellations(environment))throw Error("Cancelamento não homologado neste ambiente.");
 if(!billingControls().configurationPresent&&!billingControls().admit){
   const {error}=await db.rpc("request_upgrade_cancellation",{shop:contract.store_id,contract:contract.id});
   if(error)throw error;return;
 }
 if(process.env.BILLING_DURABLE_CANCELLATION_ENABLED!=="true")throw Error("Cancelamento em homologação financeira.");
 const account=await accountContext(db,environment,true);
 const {data,error}=await db.rpc("billing_request_cancellation_v3",{p_shop:contract.store_id,p_contract:contract.id,p_environment:environment,p_account:account});
 if(error||data!==true)throw Error("Cancelamento em conciliação.");
}
async function processFencedCancellation(db:SupabaseClient,contract:Contract,environment:AsaasEnvironment){
 if(process.env.BILLING_DURABLE_CANCELLATION_ENABLED!=="true")throw Error("Cancelamento em homologação financeira.");
 const account=await accountContext(db,environment,true);
 const claim=await db.rpc("billing_claim_cancellation_v3",{p_contract:contract.id,p_environment:environment,p_account:account});
 if(claim.error||typeof claim.data!=="string")throw Error("Cancelamento em conciliação.");
 const lease=claim.data;
 await cancelVerifiedProvider(contract,asaas,async()=>{
   let offset=0;const invoices:ReturnType<typeof normalizePayment>[]=[];
   for(let i=0;i<10;i++){
     const page=await asaas<{data:Charge[];hasMore:boolean}>("/subscriptions/"+contract.provider_id+"/payments?limit=100&offset="+offset);
     if(!Array.isArray(page.data)||page.data.length>100||typeof page.hasMore!=="boolean"||(page.hasMore&&!page.data.length))throw Error("Faturas inconclusivas.");
     for(const charge of page.data){
       if(charge.subscription!==contract.provider_id||charge.customer!==contract.customer_ref)throw Error("Fatura divergente.");
       const verified=normalizePayment(charge,charge.id,new Date().toISOString());
       if(invoices.some(x=>x.paymentId===verified.paymentId))throw Error("Paginação inconclusiva.");
       invoices.push(verified);
     }
     if(!page.hasMore){
       const ready=await db.rpc("billing_cancellation_ready_v3",{p_contract:contract.id,p_environment:environment,p_account:account,p_lease:lease,
         p_payments:invoices.map(({paymentId,status,amountCents,dueDate,refundDoneCents})=>({paymentId,status,amountCents,dueDate,refundDoneCents}))});
       if(ready.error||ready.data!==true){
         for(const invoice of invoices)await enqueueObservationIfDurable(db,environment,invoice.paymentId);
         throw Error("Faturas em conciliação.");
       }
       return;
     }
     offset+=page.data.length;
   }
   throw Error("Faturas em conciliação.");
 });
 // Verify deleted=true with the exact remote id; no claim of exactly-once DELETE.
 const confirmed=await db.rpc("billing_confirm_cancellation_v3",{p_contract:contract.id,p_environment:environment,p_account:account,p_lease:lease,p_provider:contract.provider_id});
 if(confirmed.error||confirmed.data!==true)throw Error("Cancelamento em conciliação.");
}
export async function processUpgradeCancellation(db:SupabaseClient,contract:Contract){
  const environment=asaasEnvironment();
  if(!canReconcileUpgradeCancellations(environment))throw Error("Cancelamento não homologado neste ambiente.");
  await assertBillingEnvironment(db,environment);
  if(billingControls().configurationPresent||billingControls().admit)return processFencedCancellation(db,contract,environment);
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
