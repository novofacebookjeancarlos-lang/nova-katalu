import test from "node:test";
import assert from "node:assert/strict";
import {tikTokAuthorize,tikTokTokenRequest,tikTokSellerToken,tikTokAuthorizedShopsRequest,selectTikTokShop} from "../src/features/marketplace/adapters/tiktok_shop/oauth.server.ts";
import {shopeeTokenRequest,shopeeShopToken,shopeeCallbackFields} from "../src/features/marketplace/adapters/shopee/oauth.server.ts";
const t={appKey:"fixture-app",appSecret:"fixture-secret",serviceId:"fixture-service"},now=1700000000;
test("TikTok seller authorize and token endpoint exact grant types",()=>{
 const auth=tikTokAuthorize(t,"a".repeat(43));assert.equal(auth.origin,"https://services.tiktokshop.com");
 assert.equal(auth.searchParams.get("service_id"),t.serviceId);assert(!auth.href.includes(t.appSecret));
 const req=tikTokTokenRequest(t,{kind:"code",code:"fixture-code"}),url=new URL(req.url);
 assert.equal(url.origin,"https://auth.tiktok-shops.com");assert.equal(url.pathname,"/api/v2/token/get");
 assert.equal(url.searchParams.get("grant_type"),"authorized_code");assert.equal(url.searchParams.get("auth_code"),"fixture-code");assert.equal(req.redirect,"error");
 const refresh=new URL(tikTokTokenRequest(t,{kind:"refresh",refresh:"fixture-refresh"}).url);
 assert.equal(refresh.pathname,"/api/v2/token/refresh");assert.equal(refresh.searchParams.get("grant_type"),"refresh_token");
});
test("TikTok absolute expirations, seller and scope checks",()=>{
 const data={access_token:"fixture-access",refresh_token:"fixture-refresh",access_token_expire_in:now+604800,refresh_token_expire_in:now+2592000,open_id:"seller-fixture",user_type:0,seller_base_region:"BR",granted_scopes:["seller.authorization.info"]};
 assert.equal(tikTokSellerToken({code:0,data},now).expires_in,604800);
 for(const change of [{user_type:1},{seller_base_region:"US"},{access_token_expire_in:604800},{granted_scopes:[]}])
  assert.throws(()=>tikTokSellerToken({code:0,data:{...data,...change}},now));
 assert.throws(()=>tikTokSellerToken({code:0,data},now,"another-seller"));assert.throws(()=>tikTokSellerToken({code:1,data},now));
});
test("TikTok signed shop lookup with access header; reject ambiguous or foreign shops",()=>{
 const req=tikTokAuthorizedShopsRequest(t,"fixture-access",now),url=new URL(req.url);
 assert.equal(url.pathname,"/authorization/202309/shops");assert.equal(req.headers.get("x-tts-access-token"),"fixture-access");
 assert.match(url.searchParams.get("sign"),/^[a-f0-9]{64}$/);assert(!req.url.includes("fixture-access"));
 const shops=[{id:"9007199254740993",region:"BR",cipher:"fixture-cipher"},{id:"123",region:"US",cipher:"other"}];
 assert.equal(selectTikTokShop({code:0,data:{shops}}).id,shops[0].id);
 assert.throws(()=>selectTikTokShop({code:0,data:{shops}},"123"));
 assert.throws(()=>selectTikTokShop({code:0,data:{shops:[...shops,{id:"456",region:"BR",cipher:"other"}]}}));
});
test("Shopee sandbox and production explicitly separated; IDs serialized exactly",async()=>{
 const app={partnerId:"123",partnerKey:"fixture-key",environment:"sandbox"},shopId="9007199254740993";
 const req=shopeeTokenRequest(app,{kind:"code",code:"fixture-code",shopId},now);
 assert.equal(new URL(req.url).origin,"https://openplatform.sandbox.test-stable.shopee.sg");
 assert.equal(new URL(req.url).pathname,"/api/v2/auth/token/get");assert.equal(req.redirect,"error");
 assert.equal(await req.text(),'{"code":"fixture-code","partner_id":123,"shop_id":9007199254740993}');
 const refresh=shopeeTokenRequest({...app,environment:"production"},{kind:"refresh",refresh:"fixture-refresh",shopId},now);
 assert.equal(new URL(refresh.url).origin,"https://partner.shopeemobile.com");
 assert.equal(new URL(refresh.url).pathname,"/api/v2/auth/access_token/get");
 assert.throws(()=>shopeeTokenRequest(app,{kind:"code",code:"fixture-code",shopId:"1e9"},now));
});
test("Shopee token scope and callback are fail closed, not proof of identity",()=>{
 const data={access_token:"fixture-access",refresh_token:"fixture-refresh",expire_in:14400,error:""};
 assert.equal(shopeeShopToken(data,"123").expectedShop,"123");
 assert.throws(()=>shopeeShopToken({...data,shop_id:456},"123"));
 assert.throws(()=>shopeeShopToken({...data,shop_id_list:[123,456]},"123"));
 const url="https://app.kataluu.com.br/api/integrations/marketplace/callback/shopee";
 assert.deepEqual(shopeeCallbackFields(new URL(url+"?code=fixture-code&shop_id=123")),{code:"fixture-code",shopId:"123"});
 assert.throws(()=>shopeeCallbackFields(new URL(url+"?code=a&code=b&shop_id=123")));
 assert.throws(()=>shopeeCallbackFields(new URL(url+"?code=a&main_account_id=123")));
});
