import type {MarketplaceChannel} from "./contract.ts";
export const marketplaceChannels=["mercado_livre","shopee","tiktok_shop"] as const satisfies readonly MarketplaceChannel[];
export const marketplaceLabels:Record<MarketplaceChannel,string>={mercado_livre:"Mercado Livre",shopee:"Shopee",tiktok_shop:"TikTok Shop"};
export type MarketplaceSummaryRow={
 channel:MarketplaceChannel;
 readiness:"not_homologated";
 localConnection:"none"|"recorded_unverified"|"unknown";
 listings:number|null;activeListings:number|null;pendingJobs:number|null;reviewJobs:number|null;
};
export type MarketplaceSummary={version:1;storeId:string;environment:"production";channels:MarketplaceSummaryRow[]};
const count=(v:unknown)=>v===null||typeof v==="number"&&Number.isSafeInteger(v)&&v>=0;
/** Treat responses as untrusted; reject missing/duplicate channels or foreign store. */
export function parseMarketplaceSummary(value:unknown,shop:string):MarketplaceSummary|null{
 if(!value||typeof value!=="object"||Array.isArray(value))return null;
 const x=value as Partial<MarketplaceSummary>;
 if(x.version!==1||x.storeId!==shop||x.environment!=="production"||
    !Array.isArray(x.channels)||x.channels.length!==marketplaceChannels.length)return null;
 if(new Set(x.channels.map(row=>row?.channel)).size!==marketplaceChannels.length)return null;
 for(const row of x.channels){
  if(!row||!marketplaceChannels.includes(row.channel)||row.readiness!=="not_homologated"||
    !["none","recorded_unverified","unknown"].includes(row.localConnection)||
    ![row.listings,row.activeListings,row.pendingJobs,row.reviewJobs].every(count))return null;
 }
 return {version:1,storeId:shop,environment:"production",channels:marketplaceChannels.map(channel=>{
   const row=x.channels!.find(item=>item.channel===channel)!;
   return {channel,readiness:row.readiness,localConnection:row.localConnection,listings:row.listings,
     activeListings:row.activeListings,pendingJobs:row.pendingJobs,reviewJobs:row.reviewJobs};
 })};
}
