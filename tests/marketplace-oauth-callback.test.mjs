import assert from "node:assert/strict";
import test from "node:test";
import {marketplaceCallbackResponse,marketplaceRedirectUri} from "../src/features/marketplace/oauth-callback.server.ts";

const urls={
  mercado_livre:"https://app.kataluu.com.br/api/integrations/marketplace/callback/mercado-livre",
  tiktok_shop:"https://app.kataluu.com.br/api/integrations/marketplace/callback/tiktok-shop",
  shopee:"https://app.kataluu.com.br/api/integrations/marketplace/callback/shopee",
};
for(const [channel,address] of Object.entries(urls)){
  test(channel+": permanent HTTPS address, disabled connection stated explicitly",async()=>{
    assert.equal(marketplaceRedirectUri(channel),address);
    const response=marketplaceCallbackResponse(new Request(address));
    assert.equal(response.status,200);
    assert.match(await response.text(),/conexão de vendedores ainda desativada/);
    assert.equal(response.headers.get("cache-control"),"private, no-store");
    assert.equal(response.headers.get("referrer-policy"),"no-referrer");
    assert.equal(response.headers.get("location"),null);
    const head=marketplaceCallbackResponse(new Request(address,{method:"HEAD"}));
    assert.equal(head.status,200);assert.equal(await head.text(),"");
  });
  test(channel+": callback codes are rejected, never echoed, redirected or persisted",async()=>{
    const response=marketplaceCallbackResponse(new Request(address+"?code=fixture-sensitive-code&state=fixture-state&shop_id=fixture-shop"));
    assert.equal(response.status,503);
    const text=await response.text();
    assert.match(text,/Nenhuma conta foi conectada/);
    for(const value of ["fixture-sensitive-code","fixture-state","fixture-shop"])assert(!text.includes(value));
    assert.equal(response.headers.get("location"),null);
    assert.equal(response.headers.get("set-cookie"),null);
  });
  test(channel+": other hosts and methods fail closed",()=>{
    for(const host of ["https://kataluu.com.br","https://tenant.kataluu.com.br","https://control.kataluu.com.br","https://app.katalu.com.br","http://app.kataluu.com.br","https://app.kataluu.com.br:444"]){
      assert.equal(marketplaceCallbackResponse(new Request(host+new URL(address).pathname)).status,404);
    }
    assert.equal(marketplaceCallbackResponse(new Request(address,{method:"POST",body:"fixture-code"})).status,405);
    assert.equal(marketplaceCallbackResponse(new Request(address+"/")).status,404);
  });
}
test("legacy MP/ME and all unrelated routes remain delegated",()=>{
  for(const path of ["/api/integrations/callback","/api/integrations/start","/api/integrations/status","/api/billing/webhook","/api/health","/"]){
    assert.equal(marketplaceCallbackResponse(new Request("https://app.kataluu.com.br"+path)),undefined);
  }
  assert.equal(marketplaceCallbackResponse(new Request("https://app.kataluu.com.br/api/integrations/marketplace/callback/unknown")).status,404);
});
