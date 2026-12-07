import {MarketplaceFault,type MarketplaceScope,type PublicationPayload,type PublicationAck} from "../../contract.ts";
import {bearer,decimalId,cents,record,providerJson} from "../../provider-protocol.server.ts";
import {mercadoLivreListingRequest} from "./read-model.server.ts";
import {prepareMercadoLivrePublication,type MercadoLivrePublicationConfiguration,type MercadoLivrePublicationDependencies} from "./publication-preflight.server.ts";

type Dependencies=MercadoLivrePublicationDependencies&Readonly<{
 /** Explicit, trusted sandbox attestation for this account/category and the
  * exact zero-stock legacy creation contract. No default implementation. */
 zeroStockPublicationApproved:(scope:MarketplaceScope,variantId:string,categoryId:string)=>Promise<boolean>;
}>;
const denied=()=>new MarketplaceFault("CONNECTION_DENIED");
const uncertain=()=>new MarketplaceFault("AMBIGUOUS_WRITE");
const unsupported=()=>new MarketplaceFault("UNSUPPORTED_OPERATION");

function verifyListing(value:unknown,scope:MarketplaceScope,payload:PublicationPayload,config:MercadoLivrePublicationConfiguration,id?:string){
 const item=record(value);
 if(typeof item.id!=="string"||!/^MLB[0-9]{1,20}$/.test(item.id)||(id!==undefined&&item.id!==id)||
   decimalId(item.seller_id)!==scope.accountId||item.site_id!=="MLB"||item.currency_id!=="BRL"||
   item.category_id!==config.categoryId||cents(item.price)!==payload.priceCents||item.available_quantity!==0||
   item.status!=="paused"||!Array.isArray(item.sub_status)||!item.sub_status.includes("out_of_stock")||
   !Array.isArray(item.tags)||!item.tags.includes("test_item")||!Array.isArray(item.variations)||item.variations.length!==0||
   item.user_product_id!=null||item.catalog_listing===true)throw uncertain();
 return item.id;
}

/** Prepared legacy test listing creation, not wired to the registry.
 * ML test users use the live host and listings may be publicly visible.
 * No seller-managed zero-stock support is assumed. No positive stock,
 * auto-retry, description follow-up, or cleanup mutation on unknown delivery. */
export async function createMercadoLivreTestListing(access:string,scope:MarketplaceScope,payload:PublicationPayload,
 config:MercadoLivrePublicationConfiguration,deps:Dependencies):Promise<PublicationAck>{
 if(scope.channel!=="mercado_livre"||scope.environment!=="sandbox"||
    !await deps.zeroStockPublicationApproved(scope,payload.variantId,config.categoryId))throw denied();
 if(config.condition!=="new"||config.listingTypeId==="free"||payload.initialStock!==0||
   !payload.name.startsWith("TESTE - NÃO COMPRAR"))throw unsupported();
 const prepared=await prepareMercadoLivrePublication(access,scope,payload,config,deps);
 if(prepared.result.model!=="legacy")throw unsupported();
 const request=new Request("https://api.mercadolibre.com/items",{method:"POST",
  headers:{...bearer(access),"Content-Type":"application/json"},body:JSON.stringify(prepared.body),
  redirect:"error",signal:AbortSignal.timeout(15000)});
 try{
  const created=record(await providerJson(request,deps.send,true));
  // A provider error or partial result after submission may be ambiguous.
  if(typeof created.id!=="string"||!/^MLB[0-9]{1,20}$/.test(created.id))throw uncertain();
  const confirmed=await providerJson(mercadoLivreListingRequest(access,created.id),deps.send);
  const externalListingId=verifyListing(confirmed,scope,payload,config,created.id);
  return {variantId:payload.variantId,requestKey:payload.requestKey,accountId:scope.accountId,environment:"sandbox",
    externalListingId,externalVariantId:"",externalProductId:null,status:"paused",confirmedStock:0};
 }catch{throw uncertain();}
}
