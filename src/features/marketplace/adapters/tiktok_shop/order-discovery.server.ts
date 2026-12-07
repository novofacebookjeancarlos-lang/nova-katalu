import {MarketplaceFault,type MarketplaceScope} from "../../contract.ts";
import {decimalId,identityMismatch,integer,invalid,providerJson,textField} from "../../provider-protocol.server.ts";
import {checkPage,collectOrderDiscoveryPages,cursorValue,discoveryWindow,tikTokOrderDiscovery} from "../../order-discovery.ts";
import {signTikTokRequest} from "./signing.ts";
import {tikTokData,type TikTokApp} from "./oauth.server.ts";
type Context=Readonly<{scope:MarketplaceScope;shopId:string;shopCipher:string;access:string;scopes:readonly string[];sandboxAppVerified:boolean}>;
/** Discover order IDs only. Caller must use canonical connection metadata
 * and authenticated authorized-shop selection. No PII leaves the decoder. */
export function tikTokOrderListRequest(app:TikTokApp,ctx:Context,from:number,to:number,cursor:string|null,timestamp:number){
 if(ctx.scope.channel!=="tiktok_shop"||ctx.scope.environment!=="sandbox"||ctx.scope.accountId!==decimalId(ctx.shopId))throw identityMismatch();
 if(!ctx.sandboxAppVerified||!ctx.scopes.includes("seller.order.info"))throw new MarketplaceFault("CONNECTION_DENIED");
 discoveryWindow(from,to);
 const path="/order/202309/orders/search",body=JSON.stringify({update_time_ge:from,update_time_lt:to});
 const query:Record<string,string>={app_key:textField(app.appKey),timestamp:String(integer(timestamp,1,9999999999)),shop_cipher:textField(ctx.shopCipher),page_size:"50"};
 const page=cursorValue(cursor);if(page!==null)query.page_token=page;
 const sign=signTikTokRequest(textField(app.appSecret),path,query,new TextEncoder().encode(body));
 const url=new URL(path,"https://open-api.tiktokglobalshop.com");url.search=new URLSearchParams({...query,sign}).toString();
 return new Request(url,{method:"POST",headers:{Accept:"application/json","Content-Type":"application/json","x-tts-access-token":textField(ctx.access)},body,redirect:"error",signal:AbortSignal.timeout(15000)});
}
export function tikTokOrderPage(value:unknown,previous:string|null){
 const data=tikTokData(value);
 if(!Array.isArray(data.orders)||data.orders.length>50)throw invalid();
 return checkPage(data.orders.map(tikTokOrderDiscovery),data.next_page_token,previous);
}


/** Prepared sandbox-only read, not registered in the production engine.
 * Transport and timestamp are injected; no ambient fetch or retry. */
export function discoverTikTokOrders(app:TikTokApp,ctx:Context,from:number,to:number,
 send:(request:Request)=>Promise<Response>,nowSeconds:()=>number){
 return collectOrderDiscoveryPages(async cursor=>{
  const request=tikTokOrderListRequest(app,ctx,from,to,cursor,nowSeconds());
  return tikTokOrderPage(await providerJson(request,send),cursor);
 });
}
