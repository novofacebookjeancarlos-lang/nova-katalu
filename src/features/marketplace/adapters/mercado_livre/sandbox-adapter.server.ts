import {MarketplaceFault,type MarketplaceAdapter,type MarketplaceScope,type OrderSnapshot,type StockProjection} from "../../contract.ts";
import {bearer,cents,decimalId,identityMismatch,integer,invalid,providerJson,record,textField} from "../../provider-protocol.server.ts";
import {mercadoLivreMeRequest,mercadoLivreToken,mercadoLivreTokenRequest,verifyMercadoLivreIdentity,type MercadoLivreApp} from "./oauth.server.ts";
import {mercadoLivreListingRequest,mercadoLivreOrderFacts,mercadoLivreOrderRequest,mercadoLivreStockRequest} from "./read-model.server.ts";

type Send=(request:Request)=>Promise<Response>;
/** Trusted canonical mapping, not browser input. Caller must prove that the
 * UP has no competing listing allocations and belongs to this connection. */
type WarehouseBinding=Readonly<{userProductId:string;storeId:string;nodeId:string}>;
type Dependencies=Readonly<{send:Send;warehouse:(scope:MarketplaceScope,projection:StockProjection)=>Promise<WarehouseBinding|null>}>;
const denied=()=>new MarketplaceFault("CONNECTION_DENIED");
const unsupported=()=>new MarketplaceFault("UNSUPPORTED_OPERATION");
const uncertain=()=>new MarketplaceFault("AMBIGUOUS_WRITE");

function sandbox(scope:MarketplaceScope){
 if(scope.channel!=="mercado_livre"||scope.environment!=="sandbox")throw denied();
}
async function testSeller(send:Send,access:string,scope:MarketplaceScope){
 sandbox(scope);
 const me=record(await providerJson(mercadoLivreMeRequest(access),send));
 verifyMercadoLivreIdentity(me,scope.accountId);
 if(!Array.isArray(me.tags)||!me.tags.includes("test_user"))throw denied();
 return me;
}
export async function refreshMercadoLivreSandbox(app:MercadoLivreApp,send:Send,scope:MarketplaceScope,refresh:string){
 sandbox(scope);
 const token=mercadoLivreToken(await providerJson(mercadoLivreTokenRequest(app,{kind:"refresh",refresh}),send,true),scope.accountId);
 await testSeller(send,token.access_token,scope);
 return token;
}

/** Map only a verified simple test sale. Unsupported monetary states are
 * observed/reviewed, never interpreted as a physical return. */
export function mercadoLivreSandboxOrder(value:unknown,scope:MarketplaceScope,resource:string):OrderSnapshot{
 sandbox(scope);
 const raw=record(value),facts=mercadoLivreOrderFacts(raw,scope.accountId,resource);
 if(!Array.isArray(raw.tags)||!raw.tags.includes("test_order"))throw denied();
 if(facts.risk||raw.tags.includes("unfulfilled")||raw.tags.includes("fraud_risk_detected"))throw new MarketplaceFault("STOCK_REVIEW");
 const total=integer(facts.totalCents,0,2147483647);
 const lines=facts.lines.map(line=>({externalListingId:line.listingId,externalVariantId:line.variationId??"",
  quantity:integer(line.quantity,1,999),unitPriceCents:integer(line.unitPriceCents,0,2147483647)}));
 if(lines.reduce((sum,line)=>sum+line.quantity*line.unitPriceCents,0)!==total)throw new MarketplaceFault("STOCK_REVIEW");
 if(new Set(lines.map(line=>line.externalListingId+":"+line.externalVariantId)).size!==lines.length)throw invalid();
 let state:OrderSnapshot["state"];
 if(facts.status==="paid"){
   if(!Array.isArray(raw.payments)||!raw.payments.length||raw.payments.length>100)throw new MarketplaceFault("STOCK_REVIEW");
   let approved=0;
   for(const value of raw.payments){
    const payment=record(value);
    if(payment.currency_id!=="BRL"||payment.status!=="approved"||
       (payment.transaction_amount_refunded!==undefined&&cents(payment.transaction_amount_refunded)!==0))throw new MarketplaceFault("STOCK_REVIEW");
    approved+=cents(payment.transaction_amount);
   }
   if(approved!==total)throw new MarketplaceFault("STOCK_REVIEW");
   state="sold";
 }else if(facts.status==="cancelled")state="canceled";
 else if(["confirmed","payment_required","payment_in_process","partially_paid"].includes(facts.status))state="reserved";
 else throw new MarketplaceFault("STOCK_REVIEW");
 return {accountId:facts.accountId,environment:scope.environment,externalOrderId:facts.orderId,
  version:new Date(facts.modified).toISOString(),state,totalCents:total,lines};
}

async function stockSnapshot(send:Send,access:string,scope:MarketplaceScope,binding:WarehouseBinding){
 let version:string|null=null;
 const value=record(await providerJson(mercadoLivreStockRequest(access,binding.userProductId),async req=>{
   const response=await send(req);version=response.headers.get("x-version");
   if(response.status!==200)throw invalid();
   return response;
 }));
 if(!version||!/^\d{1,20}$/.test(version))throw invalid();
 if(value.id!==binding.userProductId||decimalId(value.user_id)!==scope.accountId)throw identityMismatch();
 if(!Array.isArray(value.locations)||value.locations.length!==1)throw unsupported();
 const location=record(value.locations[0]);
 if(location.type!=="seller_warehouse"||decimalId(location.store_id)!==decimalId(binding.storeId)||
    textField(location.network_node_id,100)!==binding.nodeId)throw identityMismatch();
 return {version,quantity:integer(location.quantity,0,2147483647)};
}
async function writeStock(send:Send,access:string,scope:MarketplaceScope,projection:StockProjection,binding:WarehouseBinding){
 // Never assume a variation or grouped UP can share this single projection.
 if(projection.externalVariantId!==""||projection.externalProductId!==binding.userProductId)throw unsupported();
 const listing=record(await providerJson(mercadoLivreListingRequest(access,projection.externalListingId),send));
 if(listing.id!==projection.externalListingId||decimalId(listing.seller_id)!==scope.accountId||
    listing.user_product_id!==binding.userProductId)throw identityMismatch();
 if(!Array.isArray(listing.variations)||listing.variations.length!==0)throw unsupported();
 const current=await stockSnapshot(send,access,scope,binding);
 const quantity=integer(projection.quantity,0,2147483647);
 if(current.quantity===quantity)return;
 const request=new Request("https://api.mercadolibre.com/user-products/"+binding.userProductId+"/stock/type/seller_warehouse",{
  method:"PUT",headers:{...bearer(access),"Content-Type":"application/json","x-version":current.version},
  body:JSON.stringify({locations:[{store_id:decimalId(binding.storeId),network_node_id:textField(binding.nodeId,100),quantity}]}),
  redirect:"error",signal:AbortSignal.timeout(15000)});
 try{
   const response=await send(request);
   if(response.status!==200&&response.status!==204)throw uncertain();
   await response.body?.cancel();
   // The provider's 2xx does not prove the projection; re-read exact location.
   if((await stockSnapshot(send,access,scope,binding)).quantity!==quantity)throw uncertain();
 }catch{throw uncertain();}
}

/** Real protocol adapter with injected transport, not registered in the Worker.
 * Mercado Livre uses the same API origin for test users and live accounts.
 * A sandbox flag alone is insufficient: verify the remote user tag before IO
 * to business endpoints. No direct database write, no ambient fetch, no retry. */
export function createMercadoLivreSandboxAdapter(deps:Dependencies):MarketplaceAdapter{
 return {
  channel:"mercado_livre",
  async verifyWebhook(){return null;}, // notifications are hints; no verified admission yet
  async fetchOrder(access,scope,resource){
    await testSeller(deps.send,access,scope);
    const value=await providerJson(mercadoLivreOrderRequest(access,resource),deps.send);
    return mercadoLivreSandboxOrder(value,scope,resource);
  },
  async setStock(access,scope,projection){
    const seller=await testSeller(deps.send,access,scope);
    if(!Array.isArray(seller.tags)||!seller.tags.includes("warehouse_management"))throw unsupported();
    const binding=await deps.warehouse(scope,projection);
    if(!binding)throw unsupported();
    return writeStock(deps.send,access,scope,projection,binding);
  },
  async execute(){throw unsupported();},
 };
}
