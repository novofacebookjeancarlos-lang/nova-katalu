import {MarketplaceFault,type MarketplaceScope,type StockProjection} from "../../contract.ts";
import {decimalId,identityMismatch,integer,invalid,record,textField} from "../../provider-protocol.server.ts";
import {signTikTokRequest} from "./signing.ts";
import {tikTokData,type TikTokApp} from "./oauth.server.ts";

type SellerContext=Readonly<{scope:MarketplaceScope;shopId:string;shopCipher:string;access:string;scopes:readonly string[]}>;
function signedRequest(app:TikTokApp,ctx:SellerContext,path:string,scope:string,payload:unknown,timestamp:number){
 if(ctx.scope.channel!=="tiktok_shop"||ctx.scope.environment!=="sandbox"||decimalId(ctx.shopId)!==ctx.scope.accountId)
  throw identityMismatch();
 if(!ctx.scopes.includes(scope))throw new MarketplaceFault("CONNECTION_DENIED");
 const body=JSON.stringify(payload),bytes=new TextEncoder().encode(body);
 const query={app_key:textField(app.appKey),timestamp:String(integer(timestamp,1,9999999999)),shop_cipher:textField(ctx.shopCipher)};
 const sign=signTikTokRequest(textField(app.appSecret),path,query,bytes);
 const url=new URL(path,"https://open-api.tiktokglobalshop.com");
 url.search=new URLSearchParams({...query,sign}).toString();
 return new Request(url,{method:"POST",headers:{Accept:"application/json","Content-Type":"application/json","x-tts-access-token":textField(ctx.access)},
   body,redirect:"error",signal:AbortSignal.timeout(15000)});
}
function target(projection:StockProjection){
 const productId=decimalId(projection.externalListingId),skuId=decimalId(projection.externalVariantId);
 if(projection.externalProductId!==null&&projection.externalProductId!==productId)throw identityMismatch();
 return {productId,skuId};
}
/** Only explicit, verified single seller-managed warehouse mapping. No fan-out. */
export function tikTokStockRequest(app:TikTokApp,ctx:SellerContext,projection:StockProjection,warehouseId:string,timestamp:number){
 const {productId,skuId}=target(projection);
 return signedRequest(app,ctx,"/product/202309/products/"+productId+"/inventory/update","seller.product.write",
   {skus:[{id:skuId,inventory:[{warehouse_id:decimalId(warehouseId),quantity:integer(projection.quantity,0,2147483647)}]}]},timestamp);
}
export function tikTokInventoryReadRequest(app:TikTokApp,ctx:SellerContext,projection:StockProjection,timestamp:number){
 const {productId,skuId}=target(projection);
 return signedRequest(app,ctx,"/product/202309/inventory/search","seller.product.basic",{product_ids:[productId],sku_ids:[skuId]},timestamp);
}
/** The price field is explicit: the app's approved regional contract determines
 * amount vs sale_price. No price-field fallback/retry after a remote write. */
export function tikTokPriceRequest(app:TikTokApp,ctx:SellerContext,productId:string,skuId:string,
 priceCents:number,field:"amount"|"sale_price",timestamp:number){
 const cents=integer(priceCents,1,2147483647);
 if(field!=="amount"&&field!=="sale_price")throw invalid();
 const amount=Math.floor(cents/100)+"."+String(cents%100).padStart(2,"0");
 return signedRequest(app,ctx,"/product/202309/products/"+decimalId(productId)+"/prices/update","seller.product.write",
   {skus:[{id:decimalId(skuId),price:{currency:"BRL",[field]:amount}}]},timestamp);
}
const uncertain=()=>new MarketplaceFault("AMBIGUOUS_WRITE");
/** HTTP 200 or envelope code 0 is not proof of an applied quantity. */
export function requireTikTokStockReceipt(value:unknown):void{
 try{
   const data=tikTokData(value);
   if(data.errors!==undefined&&(!Array.isArray(data.errors)||data.errors.length!==0))throw uncertain();
 }catch{throw uncertain();}
}
/** Compare authenticated readback of exact product, SKU and single warehouse.
 * Any mismatch, extra warehouse or unavailable data is an uncertain write. */
export function verifyTikTokInventory(value:unknown,projection:StockProjection,warehouseId:string):void{
 try{
  const {productId,skuId}=target(projection),data=tikTokData(value);
  if(!Array.isArray(data.inventory)||data.inventory.length!==1)throw uncertain();
  const product=record(data.inventory[0]);
  if(decimalId(product.product_id)!==productId||!Array.isArray(product.skus)||product.skus.length!==1)throw uncertain();
  const sku=record(product.skus[0]);
  if(decimalId(sku.id)!==skuId||sku.total_available_quantity!==projection.quantity||
    !Array.isArray(sku.warehouse_inventory)||sku.warehouse_inventory.length!==1)throw uncertain();
  const warehouse=record(sku.warehouse_inventory[0]);
  if(decimalId(warehouse.warehouse_id)!==decimalId(warehouseId)||warehouse.available_quantity!==projection.quantity)throw uncertain();
 }catch{throw uncertain();}
}
