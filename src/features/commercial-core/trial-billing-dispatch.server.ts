import type {SupabaseClient} from "@supabase/supabase-js";
import type {AsaasEnvironment} from "../../lib/asaas.server.ts";
import {accountContext} from "../platform-subscription/billing-durable-queue.server.ts";
import {billingControls,canCreateCommercialQuote} from "../platform-subscription/billing-durable-policy.ts";
import {startCanonicalBundle} from "./canonical-bundle-provider.server.ts";

type DueTrial={storeId:string;actorId:string;operationId:string};
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

/** No independent payment writer: bounded due-only dispatch into the canonical
 * provider claim, external-reference recovery and verified webhook pipeline. */
export async function dispatchDueTrialBilling(db:SupabaseClient,environment:AsaasEnvironment){
 const controls=billingControls();
 if(!controls.newContracts||!canCreateCommercialQuote(environment))return {done:0,failed:0};
 const account=await accountContext(db,environment,true);
 const {data,error}=await db.rpc("billing_claim_due_trials",{p_environment:environment,p_account:account,p_limit:5});
 if(error||!Array.isArray(data)||data.length>5)throw Error("TRIAL_DISPATCH_UNAVAILABLE");
 const items=data as DueTrial[];
 if(items.some(x=>!x||![x.storeId,x.actorId,x.operationId].every(v=>typeof v==="string"&&uuid.test(v))))throw Error("TRIAL_DISPATCH_INVALID");
 let done=0,failed=0;
 // Provider claims and reference recovery already prevent duplicate subscription POSTs.
 // Never pass invented payer details; a previously verified customer must exist.
 for(const t of items){
  try{
   const r=await startCanonicalBundle(db,environment,t.storeId,{id:t.actorId,email:""},{action:"payBundle",operationId:t.operationId},true);
   if(r.state==="confirmed"||r.state==="pending")done++;else failed++;
  }catch{failed++;}
 }
 return {done,failed};
}
