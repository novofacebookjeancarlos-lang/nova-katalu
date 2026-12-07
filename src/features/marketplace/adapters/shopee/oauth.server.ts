import {decimalId,identityMismatch,integer,invalid,record,textField,tokenPair} from "../../provider-protocol.server.ts";
import {signShopeeRequest} from "./signing.ts";
import type {MarketplaceEnvironment} from "../../contract.ts";
export type ShopeeApp=Readonly<{partnerId:string;partnerKey:string;environment:MarketplaceEnvironment}>;
type Grant={kind:"code";code:string;shopId:string}|{kind:"refresh";refresh:string;shopId:string};
/** V1 individual shop only. Main-account and merchant fan-out remain unsupported
 * until the canonical credential model supports multiple independent shop tokens. */
export function shopeeTokenRequest(app:ShopeeApp,grant:Grant,timestamp:number):Request{
  const host=app.environment==="sandbox"?"https://openplatform.sandbox.test-stable.shopee.sg":
    app.environment==="production"?"https://partner.shopeemobile.com":null;
  if(!host)throw invalid();
  const path=grant.kind==="code"?"/api/v2/auth/token/get":"/api/v2/auth/access_token/get";
  const partner=decimalId(app.partnerId),shop=decimalId(grant.shopId),stamp=String(integer(timestamp,1,9999999999));
  const sign=signShopeeRequest(textField(app.partnerKey),partner,path,stamp,{kind:"public"});
  const url=new URL(path,host);
  url.search=new URLSearchParams({partner_id:partner,timestamp:stamp,sign}).toString();
  const field=grant.kind==="code"?"code":"refresh_token";
  const credential=textField(grant.kind==="code"?grant.code:grant.refresh);
  // Numeric identifiers validated as exact decimal strings; JSON numeric literals
  // are not passed through Number (which could round a 64-bit shop identifier).
  const body='{"'+field+'":'+JSON.stringify(credential)+',"partner_id":'+partner+',"shop_id":'+shop+'}';
  return new Request(url,{method:"POST",headers:{Accept:"application/json","Content-Type":"application/json"},body,
    redirect:"error",signal:AbortSignal.timeout(15000)});
}
export function shopeeShopToken(value:unknown,expectedShop:string){
  const data=record(value),shop=decimalId(expectedShop);
  if(data.error!==undefined&&data.error!=="")throw invalid();
  if(data.shop_id!==undefined&&decimalId(data.shop_id)!==shop)throw identityMismatch();
  if(data.shop_id_list!==undefined||data.merchant_id_list!==undefined||data.main_account_id!==undefined)throw identityMismatch();
  // A token response alone does not prove identity. Later verify authenticated
  // shop profile before persisting, including region and environment.
  return {...tokenPair(data,data.expire_in),expectedShop:shop};
}
export function shopeeCallbackFields(url:URL){
  if(url.href.split("?")[0]!=="https://app.kataluu.com.br/api/integrations/marketplace/callback/shopee")throw invalid();
  if(url.searchParams.has("main_account_id")||url.searchParams.getAll("code").length!==1||url.searchParams.getAll("shop_id").length!==1)throw invalid();
  return {code:textField(url.searchParams.get("code"),2048),shopId:decimalId(url.searchParams.get("shop_id"))};
}
// Callback fields are untrusted. Do not invoke exchange without a verified,
// single-use attempt bound to merchant session, shop, provider and environment.
