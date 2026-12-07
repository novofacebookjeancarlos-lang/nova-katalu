import type {SupabaseClient} from "@supabase/supabase-js";
import {MarketplaceFault,type MarketplaceChannel,type MarketplaceEnvironment,type MarketplacePorts,
  type MarketplaceScope,type MarketplaceJob,type OrderSnapshot,type JobDisposition,type MarketplaceEvent,type OrderOutcome,type StockProjection,type PublicationPayload} from "./contract.ts";

type Dependencies={
  allowed:(scope:MarketplaceScope)=>Promise<boolean>;
  getAccess:(scope:MarketplaceScope)=>Promise<string>;
};
const knownCodes=new Set(["AUTH_REQUIRED","RATE_LIMIT","INVALID_PROVIDER_DATA","CONNECTION_DENIED",
  "IDENTITY_MISMATCH","AMBIGUOUS_WRITE","TRANSIENT_READ","STOCK_REVIEW","UNSUPPORTED_OPERATION"] as const);
const rpcFailure=(error:{message:string}):never=>{
  const code=error.message.replace(/^MARKETPLACE_/,"") as MarketplaceFault["code"];
  if(knownCodes.has(code))throw new MarketplaceFault(code);
  // Do not expose provider responses, SQL values, token data or account IDs.
  throw Error("Operação persistente do marketplace indisponível.");
};
function parameters(scope:MarketplaceScope){
  return {p_shop:scope.storeId,p_channel:scope.channel,p_environment:scope.environment,p_account:scope.accountId};
}
function parseJob(data:unknown,channel:MarketplaceChannel,environment:MarketplaceEnvironment):MarketplaceJob|null{
  if(data===null)return null;
  if(!data||typeof data!=="object")throw Error("Job inválido.");
  const j=data as MarketplaceJob;
  if(typeof j.id!=="string"||typeof j.leaseId!=="string"||!j.scope||
     j.scope.channel!==channel||j.scope.environment!==environment||
     typeof j.scope.storeId!=="string"||typeof j.scope.accountId!=="string"||
     !["webhook","reconcile","publish","update","pause","close","stock","price","orders"].includes(j.kind)||
     typeof j.jobKey!=="string"||typeof j.resourceKey!=="string"||
     !Number.isSafeInteger(j.attempts)||j.attempts<1||j.attempts>12)
    throw Error("Job inválido.");
  return j;
}

/** Backend-only composition. No parallel persistence and no production
 * registration. Authorization and credentials are provided by the canonical
 * composition, never by a request body or by a provider adapter. */
export function createMarketplacePorts(db:SupabaseClient,deps:Dependencies):MarketplacePorts{
  return {
    async resolveAccount(channel,environment,accountId){
      const {data,error}=await db.rpc("marketplace_resolve_account",{p_channel:channel,p_environment:environment,p_account:accountId});
      if(error)rpcFailure(error);
      return typeof data==="string"?{storeId:data,channel,environment,accountId}:null;
    },
    allowed:deps.allowed,
    async admit(scope:MarketplaceScope,event:MarketplaceEvent){
      if(scope.accountId!==event.accountId||scope.environment!==event.environment)
        throw new MarketplaceFault("IDENTITY_MISMATCH");
      const {data,error}=await db.rpc("marketplace_admit",{...parameters(scope),p_event:event.eventKey,p_resource:event.resourceKey});
      if(error)rpcFailure(error);
      if(data!=="queued"&&data!=="duplicate")throw Error("Admissão não confirmada.");
      return data;
    },
    async claim(channel,environment){
      const {data,error}=await db.rpc("marketplace_claim",{p_channel:channel,p_environment:environment});
      if(error)rpcFailure(error);
      return parseJob(data,channel,environment);
    },
    getAccess:deps.getAccess,
    async reconcileOrder(job:MarketplaceJob,snapshot:OrderSnapshot):Promise<OrderOutcome>{
      if(snapshot.accountId!==job.scope.accountId||snapshot.environment!==job.scope.environment||
         snapshot.externalOrderId!==job.resourceKey)throw new MarketplaceFault("IDENTITY_MISMATCH");
      const {data,error}=await db.rpc("marketplace_reconcile_order",{p_job:job.id,p_lease:job.leaseId,p_snapshot:snapshot});
      if(error)rpcFailure(error);
      if(data==="applied"||data==="already_applied"||data==="needs_review")return data;
      throw Error("Lease ou reconciliação não confirmada.");
    },
    async scheduleStock(channel,environment,limit){
      const {data,error}=await db.rpc("marketplace_schedule_stock",{p_channel:channel,p_environment:environment,p_limit:limit});
      if(error)rpcFailure(error);
      if(!Number.isInteger(data)||data<0||data>limit)throw Error("Agendamento de estoque inválido.");
      return data;
    },
    async stockPayload(job){
      const {data,error}=await db.rpc("marketplace_stock_payload",{p_channel:job.scope.channel,p_environment:job.scope.environment,p_job:job.id,p_lease:job.leaseId});
      if(error)rpcFailure(error);
      if(data?.status==="superseded")return null;
      if(data?.status!=="ready"||data.listingId!==job.resourceKey||data.version!==job.desiredVersion||
        !Number.isSafeInteger(data.version)||!Number.isSafeInteger(data.quantity)||data.quantity<0||
        typeof data.externalListingId!=="string"||typeof data.externalVariantId!=="string"||
        (data.externalProductId!==null&&typeof data.externalProductId!=="string"))throw Error("Projeção de estoque inválida.");
      return {listingId:data.listingId,version:data.version,quantity:data.quantity,externalListingId:data.externalListingId,
        externalVariantId:data.externalVariantId,externalProductId:data.externalProductId} as StockProjection;
    },
    async enqueuePublication(scope,variantId,requestId){
      if(!await deps.allowed(scope))throw new MarketplaceFault("CONNECTION_DENIED");
      const {data,error}=await db.rpc("marketplace_enqueue_publication",{...parameters(scope),p_variant:variantId,p_request:requestId});
      if(error)rpcFailure(error);
      if(data!=="queued"&&data!=="duplicate")throw Error("Publicação não admitida.");
      return data;
    },
    async publicationPayload(job){
      const {data,error}=await db.rpc("marketplace_publication_payload",{p_job:job.id,p_lease:job.leaseId});
      if(error)rpcFailure(error);
      if(!data||data.variantId!==job.resourceKey||data.requestKey!==job.jobKey||data.initialStock!==0||
        typeof data.productId!=="string"||typeof data.name!=="string"||typeof data.label!=="string"||
        typeof data.description!=="string"||!Number.isSafeInteger(data.priceCents)||data.priceCents<0||
        !Array.isArray(data.photos)||!data.photos.every((v:unknown)=>typeof v==="string")||
        !data.attributes||typeof data.attributes!=="object"||Array.isArray(data.attributes))throw Error("Produto inválido.");
      return data as PublicationPayload;
    },
    async finish(job:MarketplaceJob,result:JobDisposition){
      if(result.state==="done"&&result.publicationAck){
        if(result.stockAck)throw Error("Confirmação ambígua.");
        const {data,error}=await db.rpc("marketplace_finish_publication",{p_channel:job.scope.channel,p_environment:job.scope.environment,
          p_job:job.id,p_lease:job.leaseId,p_receipt:result.publicationAck});
        if(error)rpcFailure(error);
        return data===true;
      }
      if(result.state==="done"&&result.stockAck){
        const a=result.stockAck;
        const {data,error}=await db.rpc("marketplace_finish_stock",{p_channel:job.scope.channel,p_environment:job.scope.environment,
          p_job:job.id,p_lease:job.leaseId,p_listing:a.listingId,p_version:a.version,p_quantity:a.quantity});
        if(error)rpcFailure(error);
        return data===true;
      }
      const {data,error}=await db.rpc("marketplace_finish",{
        p_channel:job.scope.channel,p_environment:job.scope.environment,p_job:job.id,p_lease:job.leaseId,
        p_state:result.state,p_code:result.state==="done"?null:result.code,
        p_retry_at:result.state==="retry"?new Date(result.retryAt).toISOString():null,
        p_cooldown:result.state!=="done"&&result.cooldownUntil?new Date(result.cooldownUntil).toISOString():null,
      });
      if(error)rpcFailure(error);
      return data===true;
    },
  };
}
