import {MarketplaceFault,type MarketplaceScope} from "../../contract.ts";
import {decimalId,identityMismatch,integer,invalid,providerJson,record,textField} from "../../provider-protocol.server.ts";
import {checkPage,collectOrderDiscoveryPages,cursorValue,discoveryWindow,shopeeOrderDiscovery} from "../../order-discovery.ts";
import {signShopeeRequest} from "./signing.ts";
import type {ShopeeApp} from "./oauth.server.ts";
type Context=Readonly<{scope:MarketplaceScope;shopId:string;access:string;sandboxShopVerified:boolean}>;
export function shopeeOrderListRequest(app:ShopeeApp,ctx:Context,from:number,to:number,cursor:string|null,timestamp:number){
 if(ctx.scope.channel!=="shopee"||ctx.scope.environment!=="sandbox"||app.environment!=="sandbox"||ctx.scope.accountId!==decimalId(ctx.shopId))throw identityMismatch();
 if(!ctx.sandboxShopVerified)throw new MarketplaceFault("CONNECTION_DENIED");
 discoveryWindow(from,to);
 const path="/api/v2/order/get_order_list",partner=decimalId(app.partnerId),shop=decimalId(ctx.shopId),access=textField(ctx.access),stamp=String(integer(timestamp,1,9999999999));
 const sign=signShopeeRequest(textField(app.partnerKey),partner,path,stamp,{kind:"shop",access,id:shop});
 const url=new URL(path,"https://openplatform.sandbox.test-stable.shopee.sg");
 url.search=new URLSearchParams({partner_id:partner,shop_id:shop,timestamp:stamp,access_token:access,sign,time_range_field:"update_time",time_from:String(from),time_to:String(to),page_size:"50",response_optional_fields:"order_status"}).toString();
 const page=cursorValue(cursor);if(page!==null)url.searchParams.set("cursor",page);
 return new Request(url,{headers:{Accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(15000)});
}
export function shopeeOrderPage(value:unknown,previous:string|null){
 const root=record(value),data=record(root.response);
 if(root.error!==""||typeof data.more!=="boolean"||!Array.isArray(data.order_list)||data.order_list.length>50)throw invalid();
 const next=cursorValue(data.next_cursor);
 if(data.more!==(next!==null))throw invalid();
 return checkPage(data.order_list.map(shopeeOrderDiscovery),next,previous);
}


/** Prepared sandbox-only read, not registered in the production engine.
 * Transport and timestamp are injected; no ambient fetch or retry. */
export function discoverShopeeOrders(app:ShopeeApp,ctx:Context,from:number,to:number,
 send:(request:Request)=>Promise<Response>,nowSeconds:()=>number){
 return collectOrderDiscoveryPages(async cursor=>{
  const request=shopeeOrderListRequest(app,ctx,from,to,cursor,nowSeconds());
  return shopeeOrderPage(await providerJson(request,send),cursor);
 });
}
