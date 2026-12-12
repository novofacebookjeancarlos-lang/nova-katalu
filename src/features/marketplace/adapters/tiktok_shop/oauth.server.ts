import {decimalId,identityMismatch,integer,invalid,record,stateValue,textField,tokenPair} from "../../provider-protocol.server.ts";
import {signTikTokRequest} from "./signing.ts";
export type TikTokApp=Readonly<{appKey:string;appSecret:string;serviceId:string}>;
type Grant={kind:"code";code:string}|{kind:"refresh";refresh:string};
/** Only the global seller link confirmed in the collected guide.
 * Regional service hosts need explicit review; never accept an arbitrary URL. */
export function tikTokAuthorize(app:TikTokApp,state:string):URL{
  const url=new URL("https://services.tiktokshop.com/open/authorize");
  url.searchParams.set("service_id",textField(app.serviceId,128));
  url.searchParams.set("state",stateValue(state));
  return url;
}
export function tikTokTokenRequest(app:TikTokApp,grant:Grant):Request{
  const url=new URL(grant.kind==="code"?"/api/v2/token/get":"/api/v2/token/refresh","https://auth.tiktok-shops.com");
  url.searchParams.set("app_key",textField(app.appKey));
  url.searchParams.set("app_secret",textField(app.appSecret));
  url.searchParams.set("grant_type",grant.kind==="code"?"authorized_code":"refresh_token");
  if(grant.kind==="code")url.searchParams.set("auth_code",textField(grant.code,2048));
  else url.searchParams.set("refresh_token",textField(grant.refresh));
  // The official GET token endpoints contain secrets in query; never log the URL.
  return new Request(url,{headers:{Accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(15000)});
}
export function tikTokData(value:unknown){
  const envelope=record(value);
  if(envelope.code!==0)throw invalid();
  return record(envelope.data);
}
export function tikTokSellerToken(value:unknown,nowSeconds:number,expectedOpenId?:string){
  const data=tikTokData(value),openId=textField(data.open_id,200);
  if(data.user_type!==0||data.seller_base_region!=="BR"||(expectedOpenId!==undefined&&openId!==expectedOpenId))
    throw identityMismatch();
  const now=integer(nowSeconds,1,9999999999);
  const expiry=integer(data.access_token_expire_in,now+1,now+315360000);
  const refreshExpiresAt=integer(data.refresh_token_expire_in,now+1,now+315360000);
  if(!Array.isArray(data.granted_scopes)||data.granted_scopes.length>200)throw invalid();
  const scopes=data.granted_scopes.map(scope=>textField(scope,200));
  if(!scopes.includes("seller.authorization.info"))throw invalid();
  return {...tokenPair(data,expiry-now),openId,refreshExpiresAt,scopes};
}
export function tikTokAuthorizedShopsRequest(app:TikTokApp,access:string,timestamp:number):Request{
  const path="/authorization/202309/shops";
  const query={app_key:textField(app.appKey),timestamp:String(integer(timestamp,1,9999999999))};
  const sign=signTikTokRequest(textField(app.appSecret),path,query,null);
  const url=new URL(path,"https://open-api.tiktokglobalshop.com");
  url.search=new URLSearchParams({...query,sign}).toString();
  return new Request(url,{headers:{Accept:"application/json","Content-Type":"application/json","x-tts-access-token":textField(access)},redirect:"error",signal:AbortSignal.timeout(15000)});
}
/** Shop cipher is sensitive connection metadata. Return only the selected shop;
 * do not silently choose the first among several authorized Brazilian stores. */
export function selectTikTokShop(value:unknown,expectedShopId?:string){
  const data=tikTokData(value);
  if(!Array.isArray(data.shops)||data.shops.length>1000)throw invalid();
  const shops=data.shops.map(raw=>{
    const shop=record(raw);
    return {id:decimalId(shop.id),region:textField(shop.region,8),cipher:textField(shop.cipher,2048)};
  }).filter(shop=>shop.region==="BR"&&(expectedShopId===undefined||shop.id===decimalId(expectedShopId)));
  if(shops.length!==1)throw identityMismatch();
  return shops[0];
}
