import type {SupabaseClient} from "@supabase/supabase-js";
import {asaas,AsaasHttpError,type AsaasEnvironment} from "../../lib/asaas.server.ts";
import {accountContext} from "./billing-durable-queue.server.ts";
import {runBoundedWorkers} from "../../lib/durable-events.ts";

type Target={id:string;kind:"contract"|"topup"|"known_payment";resource:string;offset:number;lease:string};
type Item={id:string;subscription?:string;customer?:string;externalReference?:string};
type Page={data:Item[];hasMore:boolean};
const payId=(id:unknown):id is string=>typeof id==="string"&&/^pay_[a-zA-Z0-9_]{1,145}$/.test(id);
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
function readTarget(raw:unknown):Target{
 const t=raw as Target;
 if(!t||!/^\d{1,19}$/.test(t.id)||!uuid.test(t.lease)||!Number.isInteger(t.offset)||t.offset<0||
   !["contract","topup","known_payment"].includes(t.kind)||
   (t.kind==="known_payment"?!payId(t.resource):!uuid.test(t.resource)))throw Error("SCAN_INVALID");
 return t;
}
function verifiedPage(p:Page){
 if(!Array.isArray(p.data)||p.data.length>25||typeof p.hasMore!=="boolean"||
    (p.hasMore&&!p.data.length)||p.data.some(x=>!payId(x.id)))throw Error("SCAN_UNCERTAIN");
 return p.data;
}
async function discover(db:SupabaseClient,t:Target,environment:AsaasEnvironment){
 if(t.kind==="known_payment")return {ids:[t.resource],offset:0};
 if(t.kind==="contract"){
   const {data:r,error}=await db.from("subscriptions").select("provider_id,customer_ref,cancellation_confirmed_at")
     .eq("id",t.resource).eq("provider_environment",environment).maybeSingle();
   if(error||!r)throw Error("SCAN_UNCERTAIN");
   if(!r.provider_id)throw Error("SCAN_UNCERTAIN"); // do not POST or bind a missing remote subscription
   if(r.cancellation_confirmed_at)return {ids:[],offset:0}; // known_payment targets survive cancellation
   if(!/^sub_[a-zA-Z0-9_]+$/.test(r.provider_id)||!r.customer_ref)throw Error("SCAN_UNCERTAIN");
   const page=await asaas<Page>("/subscriptions/"+encodeURIComponent(r.provider_id)+"/payments?limit=25&offset="+t.offset);
   const items=verifiedPage(page);
   if(items.some(x=>x.subscription!==r.provider_id||x.customer!==r.customer_ref))throw Error("SCAN_UNCERTAIN");
   return {ids:items.map(x=>x.id),offset:page.hasMore?t.offset+items.length:0};
 }
 const {data:r,error}=await db.from("ai_topups").select("provider_id,customer_ref,attempted_at")
   .eq("id",t.resource).eq("provider_environment",environment).maybeSingle();
 if(error||!r||!r.customer_ref)throw Error("SCAN_UNCERTAIN");
 if(r.provider_id){if(!payId(r.provider_id))throw Error("SCAN_UNCERTAIN");return {ids:[r.provider_id],offset:0};}
 const ref="katalu-ai-"+t.resource;
 const page=await asaas<Page>("/payments?limit=25&externalReference="+encodeURIComponent(ref)+"&customer="+encodeURIComponent(r.customer_ref));
 const items=verifiedPage(page);
 if(page.hasMore||items.length!==1||items[0].customer!==r.customer_ref||items[0].externalReference!==ref)throw Error("SCAN_UNCERTAIN");
 return {ids:[items[0].id],offset:0};
}
export async function reconcileIncrementally(db:SupabaseClient,environment:AsaasEnvironment){
 const account=await accountContext(db,environment,true);
 for(const kind of ["contract","topup","known_payment"]){
  const {error}=await db.rpc("billing_seed_scan",{p_environment:environment,p_account:account,p_kind:kind});
  if(error)throw Error("SCAN_UNAVAILABLE");
 }
 const result=await runBoundedWorkers({concurrency:2,maxJobs:12,budgetMs:25000},async()=>{
  const {data,error}=await db.rpc("billing_claim_scan",{p_environment:environment,p_account:account});
  if(error)throw Error("SCAN_UNAVAILABLE");
  if(data===null)return "empty";
  const t=readTarget(data);let ids:string[]=[],offset=0,code:string|null=null;
  try{({ids,offset}=await discover(db,t,environment));}
  catch(e){
   code=e instanceof AsaasHttpError&&e.status===429?"SCAN_RATE_LIMIT":"SCAN_UNCERTAIN";
   if(e instanceof AsaasHttpError&&e.status===429)
    await db.rpc("billing_pause_provider",{p_environment:environment,p_account:account,p_seconds:e.retryAfterSeconds});
  }
  const finished=await db.rpc("billing_finish_scan",{p_environment:environment,p_account:account,p_id:t.id,p_lease:t.lease,p_ids:ids,p_next_offset:offset,p_code:code});
  return !finished.error&&finished.data===true&&!code?"done":"failed";
 });
 return result;
}
