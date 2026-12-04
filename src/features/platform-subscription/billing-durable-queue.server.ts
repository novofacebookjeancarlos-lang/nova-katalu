import type { SupabaseClient } from "@supabase/supabase-js";
import { adminDb, asaas, asaasEnvironment, type AsaasEnvironment } from "../../lib/asaas.server.ts";
import { assertBillingEnvironment, assertDurableBillingSchema } from "./billing-environment.server.ts";
import { processAsaasEvent } from "./asaas-event-processing.server.ts";
import type { AsaasEvent } from "./asaas-webhook-contract.ts";
import { billingControls, classifyJobFailure, validateBillingJob, type BillingJobKind, type BillingJob } from "./billing-durable-policy.ts";
import { normalizePayment, requiredAccount } from "./asaas-verified-payment.ts";
import { boundedInteger, runBoundedWorkers } from "../../lib/durable-events.ts";
import { syncDomainRoute } from "../custom-domain/domain-routing.server.ts";
import { syncGoogleFeed, feedEnabled } from "../google-feed/feed-storage.server.ts";

export async function accountContext(db:SupabaseClient, environment:AsaasEnvironment, verifyRemote:boolean){
  const account=requiredAccount(process.env.ASAAS_PLATFORM_ACCOUNT_ID);
  const wallet=requiredAccount(process.env.ASAAS_PLATFORM_WALLET_ID);
  await assertBillingEnvironment(db,environment);
  await assertDurableBillingSchema(db);
  const {data,error}=await db.rpc("billing_account_matches",{p_environment:environment,p_account:account,p_wallet:wallet});
  if(error||data!==true)throw Error("BILLING_ACCOUNT_NOT_VERIFIED");
  if(verifyRemote){
    const remote=await asaas<{walletId?:unknown}>("/wallets/");
    if(requiredAccount(remote.walletId)!==wallet)throw Error("BILLING_ACCOUNT_NOT_VERIFIED");
  }
  return account;
}

export async function acceptAsaasEvent(event: AsaasEvent): Promise<void> {
  const controls=billingControls();
  // Legacy admission may resume while already persisted work drains independently.
  if (!controls.admit) {
    if(controls.configured&&requiredAccount(event.accountId)!==requiredAccount(process.env.ASAAS_PLATFORM_ACCOUNT_ID))
      throw Error("BILLING_ACCOUNT_NOT_VERIFIED");
    return processAsaasEvent(event);
  }
  if(!controls.drain)throw Error("BILLING_DRAIN_REQUIRED");
  const db=adminDb(), environment=asaasEnvironment();
  const account=await accountContext(db,environment,false);
  if(requiredAccount(event.accountId)!==account)throw Error("BILLING_ACCOUNT_NOT_VERIFIED");
  const {data,error}=await db.rpc("billing_enqueue_asaas",{
    p_environment:environment,p_account:account,p_event_key:event.id,p_event_type:event.event,p_payment_id:event.paymentId,
  });
  if(error||data!==true)throw Error("BILLING_INBOX_UNAVAILABLE");
}

async function finish(db:SupabaseClient,environment:AsaasEnvironment,account:string,job:BillingJob,
 result:"done"|"retry"|"quarantine",code:string|null){
 const {data,error}=await db.rpc("billing_finish_job",{p_environment:environment,p_account:account,p_job:job.id,p_lease:job.leaseId,p_result:result,p_code:code});
 if(error||data!==true)throw Error("BILLING_LEASE_LOST");
}

async function step(db:SupabaseClient,environment:AsaasEnvironment,account:string,kind:BillingJobKind):Promise<"done"|"failed"|"empty">{
 const {data,error}=await db.rpc("billing_claim_job",{p_environment:environment,p_account:account,p_kind:kind});
 if(error)throw Error("BILLING_QUEUE_UNAVAILABLE");
 if(data===null)return "empty";
 const job=validateBillingJob(data,kind);
 if(job.accountId!==account)throw Error("BILLING_ACCOUNT_NOT_VERIFIED");
 try{
   if(kind==="payment"){
     const observedAt=new Date().toISOString();
     const raw=await asaas<unknown>("/payments/"+encodeURIComponent(job.paymentId!));
     const snapshot=normalizePayment(raw,job.paymentId!,observedAt);
     // The DB checks the current lease, writes through original RPCs and marks terminal in ONE transaction.
     const {data,error}=await db.rpc("billing_apply_fenced_payment",{
       p_environment:environment,p_account:account,p_job:job.id,p_lease:job.leaseId,p_snapshot:snapshot,
     });
     if(error)throw Error("BILLING_APPLY_UNCERTAIN");
     if(data==="applied")return "done";
     if(data==="review"||data==="lease_lost")return "failed";
     throw Error("BILLING_APPLY_UNCERTAIN");
   }
   // Only enabled projections are claimed. A switch during execution defers, never acknowledges.
   if(!billingControls().effects||
      (kind==="domain"&&process.env.KATALU_CUSTOM_DOMAINS_ENABLED!=="true")||
      (kind==="google_feed"&&!feedEnabled())){
     await finish(db,environment,account,job,"retry","EFFECT_DISABLED");return "failed";
   }
   if(kind==="domain")await syncDomainRoute(db,job.storeId!);
   else await syncGoogleFeed(db,job.storeId!);
   await finish(db,environment,account,job,"done",null);
   return "done";
 }catch(error){
   const failure=classifyJobFailure(kind,error);
   // If apply committed but response was lost, finishing the old lease fails harmlessly.
   await finish(db,environment,account,job,failure.result,failure.code).catch(()=>{});
   return "failed";
 }
}

export async function drainBillingQueue(db:SupabaseClient,environment:AsaasEnvironment){
 const controls=billingControls();
 if(!controls.configured){
   if(controls.admit)throw Error("BILLING_ACCOUNT_NOT_VERIFIED");
   return 0;
 }
 if(!controls.drain)throw Error("BILLING_DRAIN_PAUSED");
 const account=await accountContext(db,environment,true);
 const concurrency=boundedInteger(process.env.BILLING_DRAIN_CONCURRENCY,4,1,8);
 const maxJobs=boundedInteger(process.env.BILLING_DRAIN_BATCH,40,1,100);
 const financial=await runBoundedWorkers({concurrency,maxJobs,budgetMs:45000},()=>step(db,environment,account,"payment"));
 if(!controls.effects)return financial.failed;
 const kinds:BillingJobKind[]=[];
 if(process.env.KATALU_CUSTOM_DOMAINS_ENABLED==="true")kinds.push("domain");
 if(feedEnabled())kinds.push("google_feed");
 const effects=await Promise.all(kinds.map(kind=>runBoundedWorkers({concurrency:1,maxJobs:5,budgetMs:20000},()=>step(db,environment,account,kind))));
 return financial.failed+effects.reduce((n,r)=>n+r.failed,0);
}
