import { synchronizeRecurrence, synchronizePlanCancellation, type PlanCancellationIntent, type RecurrenceIntent } from "../commercial-core/recurrence-provider.server.ts";
import { billingTrace, observeBillingStep, providerFailureOutcome, reportBillingStep, type BillingTrace } from "./billing-diagnostics.ts";
import type { SupabaseClient } from "@supabase/supabase-js";
import { adminDb, asaas, asaasEnvironment, AsaasHttpError, type AsaasEnvironment } from "../../lib/asaas.server.ts";
import { assertBillingEnvironment, assertDurableBillingSchema, assertDurableInboxSchema, assertCanonicalLifecycle } from "./billing-environment.server.ts";
import type { AsaasEvent } from "./asaas-webhook-contract.ts";
import { billingControls, classifyJobFailure, validateBillingJob, type BillingJobKind, type BillingJob } from "./billing-durable-policy.ts";
import { normalizePayment, requiredAccount } from "./asaas-verified-payment.ts";
import { boundedInteger, runBoundedWorkers } from "../../lib/durable-events.ts";
import { syncDomainRoute } from "../custom-domain/domain-routing.server.ts";
import { syncGoogleFeed, feedEnabled } from "../google-feed/feed-storage.server.ts";

export async function accountContext(db:SupabaseClient, environment:AsaasEnvironment, verifyRemote:boolean, trace=billingTrace("billing")){
  let account: string, wallet: string;
  try {
    account=requiredAccount(process.env.ASAAS_PLATFORM_ACCOUNT_ID);
    wallet=requiredAccount(process.env.ASAAS_PLATFORM_WALLET_ID);
  } catch {
    throw Error("BILLING_ACCOUNT_CONFIGURATION");
  }
  const ok=()=>({result:"ok" as const});
  await observeBillingStep(trace,"billing_environment",()=>assertBillingEnvironment(db,environment),ok,"environment");
  await observeBillingStep(trace,"billing_schema",()=>verifyRemote?assertDurableBillingSchema(db):assertDurableInboxSchema(db),ok,"schema");
  await observeBillingStep(trace,"billing_account",async()=>{
    const {data,error}=await db.rpc("billing_account_matches",{p_environment:environment,p_account:account,p_wallet:wallet});
    if(error||data!==true)throw Error("BILLING_ACCOUNT_NOT_VERIFIED");
  },ok,"account_verification");
  if(verifyRemote)await observeBillingStep(trace,"billing_wallet",async()=>{
    const remote=await asaas<{
      object?: unknown; totalCount?: unknown; hasMore?: unknown;
      data?: Array<{object?: unknown; id?: unknown} | null>;
    } | null>("/wallets/");
    if(remote?.object!=="list"||remote.totalCount!==1||remote.hasMore!==false||
      !Array.isArray(remote.data)||remote.data.length!==1||remote.data[0]?.object!=="wallet"||
      typeof remote.data[0]?.id!=="string")throw Error("BILLING_WALLET_PAYLOAD");
    if(requiredAccount(remote.data[0].id)!==wallet)throw Error("BILLING_ACCOUNT_NOT_VERIFIED");
  },ok,"account_verification",error=>{
    if(error instanceof AsaasHttpError)return providerFailureOutcome(error.status);
    if(error instanceof SyntaxError||(error instanceof Error&&error.message==="BILLING_WALLET_PAYLOAD"))
      return {result:"failed",category:"payload"};
    return {result:"failed",category:error instanceof Error&&error.message==="BILLING_ACCOUNT_NOT_VERIFIED"?"account_verification":"transport"};
  });
  return account;
}

export async function acceptAsaasEvent(event: AsaasEvent, schedulePaymentDrain?: (run:()=>Promise<void>)=>Promise<void>): Promise<void> {
  const db=adminDb(), environment=asaasEnvironment();
  const account=await accountContext(db,environment,false);
  if(event.accountId!==account)throw Error("BILLING_WEBHOOK_ACCOUNT_MISMATCH");
  // Maintenance pauses sales or workers, never durable receipt. No HTTP 503 solely due to a flag.
  const {data,error}=await db.rpc("billing_admit_asaas",{
    p_environment:environment,p_account:account,p_event_key:event.id,p_event_type:event.event,p_payment_id:event.paymentId,
  });
  if(error||!["queued","classified","collision"].includes(data))throw Error("BILLING_INBOX_UNAVAILABLE");
  if(data!=="queued"||!schedulePaymentDrain||!billingControls().drain||
     !["PAYMENT_RECEIVED","PAYMENT_CONFIRMED"].includes(event.event)) return;
  const trace=billingTrace("billing");
  try{
    await schedulePaymentDrain(async()=>{
      await observeBillingStep(trace,"webhook_payment_drain",async()=>{
        const verified=await accountContext(db,environment,true,trace);
        if(verified!==account)throw Error("BILLING_ACCOUNT_NOT_VERIFIED");
        const result=await runBoundedWorkers({concurrency:2,maxJobs:2,budgetMs:5000},
          ()=>step(db,environment,account,"payment",trace));
        if(result.failed)throw Error("BILLING_WEBHOOK_DRAIN_INCOMPLETE");
      },()=>({result:"ok"})).catch(()=>{});
    });
  }catch{
    // Admission is committed. The scheduled reconciler will pick up the job.
  }
}

async function finish(db:SupabaseClient,environment:AsaasEnvironment,account:string,job:BillingJob,
 result:"done"|"retry"|"quarantine",code:string|null){
 const {data,error}=await db.rpc("billing_finish_job",{p_environment:environment,p_account:account,p_job:job.id,p_lease:job.leaseId,p_result:result,p_code:code});
 if(error||data!==true)throw Error("BILLING_LEASE_LOST");
}

async function applyPaymentJob(db: SupabaseClient,environment:AsaasEnvironment,account:string,job:BillingJob):Promise<"done"|"failed"> {
     const observedAt=new Date().toISOString();
     const raw=await asaas<unknown>("/payments/"+encodeURIComponent(job.paymentId!));
     const snapshot=normalizePayment(raw,job.paymentId!,observedAt);
     // The DB checks the current lease, writes through original RPCs and marks terminal in ONE transaction.
     const {data,error}=await db.rpc("billing_apply_fenced_payment",{
       p_environment:environment,p_account:account,p_job:job.id,p_lease:job.leaseId,p_snapshot:snapshot,
     });
     if(error){
       const code=error.message;
       if(["BILLING_IDENTITY_MISMATCH","BILLING_UNLINKED_PAYMENT","BILLING_INVALID_AMOUNT","BILLING_INVALID_SNAPSHOT","BILLING_INVALID_REFUNDS"].includes(code))throw Error(code);
       throw Error("BILLING_APPLY_UNCERTAIN");
     }
     if(data==="applied"||data==="observed")return "done";
     if(data==="review"||data==="lease_lost")return "failed";
     throw Error("BILLING_APPLY_UNCERTAIN");
}

async function applyProjectionJob(db:SupabaseClient,environment:AsaasEnvironment,account:string,job:BillingJob):Promise<"done"|"failed"> {
 const kind=job.kind;
   // Only enabled projections are claimed. A switch during execution defers, never acknowledges.
   if(!billingControls().effects||
      (kind==="domain"&&(process.env.KATALU_CUSTOM_DOMAINS_ENABLED!=="true"||process.env.BILLING_DOMAIN_PROJECTION_APPROVED!=="true"))||
      (kind==="google_feed"&&(!feedEnabled()||process.env.BILLING_GOOGLE_PROJECTION_APPROVED!=="true"))){
     await finish(db,environment,account,job,"retry","EFFECT_DISABLED");return "failed";
   }
   if(kind==="domain")await syncDomainRoute(db,job.storeId!);
   else await syncGoogleFeed(db,job.storeId!);
   await finish(db,environment,account,job,"done",null);
   return "done";
}

async function applyRecurrenceJob(db:SupabaseClient,environment:AsaasEnvironment,account:string,job:BillingJob):Promise<"done"|"failed">{
 const args={p_environment:environment,p_account:account,p_job:job.id,p_lease:job.leaseId};
 const read=async()=>{
  const {data,error}=await db.rpc("billing_recurrence_target",args);
  if(error||!data)throw Error("BILLING_RECURRENCE_UNAVAILABLE");
  return data as RecurrenceIntent | PlanCancellationIntent;
 };
 const intent=await read();
 if(intent.shopId!==job.storeId)throw Error("BILLING_RECURRENCE_IDENTITY");
 const guarded=async<T>(path:string,init?:RequestInit)=>{
  if(init?.method==="PUT"||init?.method==="DELETE"){
   const check=await read();
   if(JSON.stringify(check)!==JSON.stringify(intent))throw Error("BILLING_RECURRENCE_STALE");
  }
  return asaas<T>(path,init);
 };
 if("action" in intent&&intent.action==="cancel"){
  const result=await synchronizePlanCancellation(guarded,intent,async(paymentId)=>{
   const admission=await db.rpc("billing_request_observation",{p_environment:environment,p_account:account,p_payment_id:paymentId});
   if(admission.error||admission.data!==true)throw Error("BILLING_CANCEL_OBSERVATION");
  });
  const completed=await db.rpc("billing_complete_plan_cancellation",{...args,p_operation:result.operationId,p_provider:result.providerId,p_cutoff:result.effectiveOn});
  if(completed.error||completed.data!==true)throw Error("BILLING_LEASE_LOST");
  return "done";
 }
 const result=await synchronizeRecurrence(guarded,intent as RecurrenceIntent);
 const {data,error}=await db.rpc("billing_complete_recurrence",{...args,p_verified_cents:result.verifiedCents,p_due_on:result.effectiveOn});
 if(error||data!==true)throw Error("BILLING_LEASE_LOST");
 return "done";
}
async function step(db:SupabaseClient,environment:AsaasEnvironment,account:string,kind:BillingJobKind,trace:BillingTrace):Promise<"done"|"failed"|"empty">{
 const {data,error}=await db.rpc("billing_claim_job",{p_environment:environment,p_account:account,p_kind:kind});
 if(error)throw Error("BILLING_QUEUE_UNAVAILABLE");
 if(data===null)return "empty";
 const job=validateBillingJob(data,kind);
 if(job.accountId!==account)throw Error("BILLING_ACCOUNT_NOT_VERIFIED");
 const started=Date.now();
 try{
   return kind==="payment"?await applyPaymentJob(db,environment,account,job):kind==="recurrence"?await applyRecurrenceJob(db,environment,account,job):await applyProjectionJob(db,environment,account,job);
 }catch(error){
   if(error instanceof AsaasHttpError)
     reportBillingStep(trace,"durable_provider_read",started,providerFailureOutcome(error.status));
   if(error instanceof AsaasHttpError&&error.status===429){
     await db.rpc("billing_pause_provider",{p_environment:environment,p_account:account,p_seconds:error.retryAfterSeconds}).then(()=>{},()=>{});
   }
   const failure=classifyJobFailure(kind,error);
   // If apply committed but response was lost, finishing the old lease fails harmlessly.
   await finish(db,environment,account,job,failure.result,failure.code).catch(()=>{});
   return "failed";
 }
}

export async function drainBillingQueue(db:SupabaseClient,environment:AsaasEnvironment,trace=billingTrace("billing")){
 const controls=billingControls();
 if(!controls.configured)throw Error("BILLING_ACCOUNT_CONFIGURATION");
 if(!controls.drain)throw Error("BILLING_DRAIN_PAUSED");
 const account=await accountContext(db,environment,true,trace);
 const concurrency=boundedInteger(process.env.BILLING_DRAIN_CONCURRENCY,4,1,8);
 const maxJobs=boundedInteger(process.env.BILLING_DRAIN_BATCH,40,1,100);
 const financial=await runBoundedWorkers({concurrency,maxJobs,budgetMs:45000},()=>step(db,environment,account,"payment",trace));
 // Financial jobs already admitted must remain drainable even with sales paused.
 await assertCanonicalLifecycle(db);
 const recurrence=await runBoundedWorkers({concurrency:2,maxJobs:10,budgetMs:45000},()=>step(db,environment,account,"recurrence",trace));
 if(!controls.effects)return financial.failed+recurrence.failed;
 const kinds:BillingJobKind[]=[];
 if(process.env.KATALU_CUSTOM_DOMAINS_ENABLED==="true"&&process.env.BILLING_DOMAIN_PROJECTION_APPROVED==="true")kinds.push("domain");
 if(feedEnabled()&&process.env.BILLING_GOOGLE_PROJECTION_APPROVED==="true")kinds.push("google_feed");
 const effects=await Promise.all(kinds.map(kind=>runBoundedWorkers({concurrency:1,maxJobs:5,budgetMs:20000},()=>step(db,environment,account,kind,trace))));
 return financial.failed+recurrence.failed+effects.reduce((n,r)=>n+r.failed,0);
}
