import test from "node:test";
import assert from "node:assert/strict";
import {signTikTokRequest} from "../src/features/marketplace/adapters/tiktok_shop/signing.ts";
import {signShopeeRequest,verifyShopeePush} from "../src/features/marketplace/adapters/shopee/signing.ts";

// Independent Python hmac fixtures, synthetic keys only. Not official sandbox evidence.
const key="fixture-key";
const bytes=value=>new TextEncoder().encode(value);
test("TikTok signs sorted textual query, excluding token and sign",()=>{
  const query={timestamp:"1700000000",locale:"pt-BR",access_token:"ignored",sign:"ignored",app_key:"fixture-app"};
  assert.equal(signTikTokRequest(key,"/product/202309/categories",query,null),"961fa48ce1f0f6e7916b91079bf9ca2772454aa869050d83a5fb92dac145e685");
  assert.throws(()=>signTikTokRequest(key,"https://untrusted.invalid/path",query,null));
});
test("TikTok signs exact UTF-8 request bytes",()=>{
  const query={app_key:"fixture-app",timestamp:"1700000000"};
  const path="/product/202309/products",body=bytes('{"title":"Café"}');
  assert.equal(signTikTokRequest(key,path,query,body),"cb2ebea033727661c1435ecebba127b16214920c359f292f46c56a4c0187d5b5");
  assert.notEqual(signTikTokRequest(key,path,query,bytes('{ "title":"Café"}')),signTikTokRequest(key,path,query,body));
});
test("Shopee public and shop scopes preserve exact decimal IDs",()=>{
  assert.equal(signShopeeRequest(key,"123","/api/v2/auth/token/get","1700000000",{kind:"public"}),"f6a5787d2b77d55bd6e2636b075dc316c7760cc7f898ce8bc281e609400833e1");
  const scope={kind:"shop",access:"fixture-access",id:"9007199254740993"};
  assert.equal(signShopeeRequest(key,"123","/api/v2/product/update_stock","1700000000",scope),"5673376c97cd9c9c990b9f07a1745bbd432468642ac9c297a8122fe3b87b92b5");
  assert.throws(()=>signShopeeRequest(key,"123","/api/v2/product/update_stock","1700000000",{...scope,id:"9e15"}));
});
test("Shopee push signature binds configured URL and raw bytes; rejects tampering",()=>{
  const url="https://app.kataluu.com.br/api/integrations/marketplace/webhook/shopee";
  const body=bytes('{ "code": 2 }'),signature="873dac175983b1e79ed1a5ca5848f3dddc87eff0b7a4e71ccfd27d47089a2189";
  assert.equal(verifyShopeePush(key,url,body,signature),true);
  assert.equal(verifyShopeePush(key,url,bytes('{"code":2}'),signature),false);
  assert.equal(verifyShopeePush(key,url+"/other",body,signature),false);
  assert.equal(verifyShopeePush(key,url,body,"invalid"),false);
  assert.equal(verifyShopeePush("",url,body,signature),false);
});
