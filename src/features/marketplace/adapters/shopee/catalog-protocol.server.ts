import {MarketplaceFault,type MarketplaceScope,type StockProjection} from "../../contract.ts";
import {decimalId,identityMismatch,integer,record,textField} from "../../provider-protocol.server.ts";
import {signShopeeRequest} from "./signing.ts";
import type {ShopeeApp} from "./oauth.server.ts";

type SellerContext=Readonly<{scope:MarketplaceScope;shopId:string;access:string}>;
function signedRequest(app:ShopeeApp,ctx:SellerContext,path:string,body:string,timestamp:number){
 if(ctx.scope.channel!=="shopee"||ctx.scope.environment!=="sandbox"||app.environment!=="sandbox"||
    decimalId(ctx.shopId)!==ctx.scope.accountId)throw identityMismatch();
 const partner=decimalId(app.partnerId),shop=decimalId(ctx.shopId),stamp=String(integer(timestamp,1,9999999999));
 const access=textField(ctx.access);
 const sign=signShopeeRequest(textField(app.partnerKey),partner,path,stamp,{kind:"shop",access,id:shop});
 const url=new URL(path,"https://openplatform.sandbox.test-stable.shopee.sg");
 url.search=new URLSearchParams({partner_id:partner,timestamp:stamp,access_token:access,shop_id:shop,sign}).toString();
 // The protocol carries access_token in query. Do not log URL or request.
 return new Request(url,{method:"POST",headers:{Accept:"application/json","Content-Type":"application/json"},body,
   redirect:"error",signal:AbortSignal.timeout(15000)});
}
function modelFragment(modelId:string){
 return modelId===""?"":'"model_id":'+decimalId(modelId)+",";
}
/** Explicit seller-managed location only. Never apply one global quantity to all locations. */
export function shopeeStockRequest(app:ShopeeApp,ctx:SellerContext,projection:StockProjection,locationId:string,timestamp:number){
 const item=decimalId(projection.externalListingId),model=modelFragment(projection.externalVariantId);
 const location=JSON.stringify(textField(locationId,200)),quantity=integer(projection.quantity,0,2147483647);
 const body='{"item_id":'+item+',"stock_list":[{'+model+'"seller_stock":[{"location_id":'+location+',"stock":'+quantity+'}]}]}';
 return signedRequest(app,ctx,"/api/v2/product/update_stock",body,timestamp);
}
export function shopeePriceRequest(app:ShopeeApp,ctx:SellerContext,itemId:string,modelId:string,priceCents:number,timestamp:number){
 const cents=integer(priceCents,1,2147483647);
 const amount=Math.floor(cents/100)+"."+String(cents%100).padStart(2,"0");
 const body='{"item_id":'+decimalId(itemId)+',"price_list":[{'+modelFragment(modelId)+'"original_price":'+amount+'}]}';
 return signedRequest(app,ctx,"/api/v2/product/update_price",body,timestamp);
}
const uncertain=()=>new MarketplaceFault("AMBIGUOUS_WRITE");
/** Receipt is not a readback and must not be acknowledged by the engine alone.
 * Partial failures, wrong scope or missing location/quantity fail closed. */
export function requireShopeeStockReceipt(value:unknown,projection:StockProjection,locationId:string):void{
 try{
  const root=record(value),data=record(root.response);
  if(root.error!==""||!Array.isArray(data.failure_list)||data.failure_list.length!==0||
    !Array.isArray(data.success_list)||data.success_list.length!==1)throw uncertain();
  const receipt=record(data.success_list[0]);
  const model=projection.externalVariantId;
  if(model===""?!(receipt.model_id==null||receipt.model_id===0||receipt.model_id==="0"):decimalId(receipt.model_id)!==decimalId(model))throw uncertain();
  if(receipt.location_id!==textField(locationId,200)||receipt.stock!==projection.quantity)throw uncertain();
 }catch{throw uncertain();}
}
