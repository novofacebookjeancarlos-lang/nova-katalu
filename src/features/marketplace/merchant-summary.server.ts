import type {SupabaseClient} from "@supabase/supabase-js";
import {marketplaceChannels,type MarketplaceSummary,type MarketplaceSummaryRow} from "./merchant-summary.ts";

type CountResult={count:number|null;error:unknown};
async function verifiedCount(query:PromiseLike<CountResult>):Promise<number|null>{
 try{const result=await query;return !result.error&&Number.isSafeInteger(result.count)&&result.count!>=0?result.count:null;}
 catch{return null;}
}
/** Called only after the existing merchant status route verifies live session
 * and ownership. Query only canonical service-side tables, no credential data.
 * Historical records of this store are counted; never count another tenant
 * or mix sandbox and production. Counts are separate snapshots, not balances. */
export async function readMarketplaceSummary(db:SupabaseClient,shop:string):Promise<MarketplaceSummary>{
 const environment="production" as const;
 const channels=await Promise.all(marketplaceChannels.map(async channel=>{
   const listings=()=>db.from("marketplace_listings").select("id",{count:"exact",head:true})
     .eq("store_id",shop).eq("channel",channel).eq("environment",environment);
   const jobs=()=>db.from("marketplace_jobs").select("id",{count:"exact",head:true})
     .eq("store_id",shop).eq("channel",channel).eq("environment",environment);
   const [connection,total,active,pending,review]=await Promise.all([
     verifiedCount(db.from("commerce_connections").select("store_id",{count:"exact",head:true})
       .eq("store_id",shop).eq("provider",channel).eq("environment",environment)),
     verifiedCount(listings()),
     verifiedCount(listings().eq("status","active")),
     verifiedCount(jobs().in("state",["queued","processing","retry"])),
     verifiedCount(jobs().eq("state","quarantined")),
   ]);
   const row:MarketplaceSummaryRow={channel,readiness:"not_homologated",
     localConnection:connection===null?"unknown":connection===0?"none":"recorded_unverified",
     listings:total,activeListings:active,pendingJobs:pending,reviewJobs:review};
   return row;
 }));
 return {version:1,storeId:shop,environment,channels};
}
