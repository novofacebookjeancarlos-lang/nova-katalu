import test from "node:test";
import assert from "node:assert/strict";
import {isFeatureVisible,isPaidExpansionVisible,standbyFeatures,isBillingAccountInScope,featureStandbyResponse} from "../src/lib/product-scope.ts";

test("stand-by keeps advanced modules outside the core",()=>{
  for(const key of standbyFeatures) assert.equal(isFeatureVisible(key),false,key);
  for(const key of ["domain","mercado_pago","melhor_envio","products","orders"])
    assert.equal(isFeatureVisible(key),true,key);
});

test("only public product and photo expansions appear as paid extras",()=>{
  const visible=(code,kind="expansion",isPrivate=false)=>
    isPaidExpansionVisible({code,kind,private:isPrivate});
  assert.equal(visible("expansion.products.plus100"),true);
  assert.equal(visible("expansion.photos.plus5"),true);
  assert.equal(visible("expansion.photos.plus5","expansion",true),false);
  for(const code of ["addon.custom_domain","addon.bling","addon.google_shopping","service.ai.usage","expansion.unknown"])
    assert.equal(visible(code),false,code);
  assert.equal(visible("expansion.products.plus100","addon"),false);
});


test("optional account selectors cannot reach billing account dispatch",async()=>{
  for(const key of ["bling","bling_callback","bling_sync_job","accountant","accountant_report","accountant_job","erp_export","google_feed","google_feed_job"]){
    assert.equal(isBillingAccountInScope(new URLSearchParams({[key]:"1"})),false,key);
    assert.equal(isBillingAccountInScope(new URLSearchParams({[key]:"0",domain:"1"})),false,key);
  }
  for(const key of ["domain","plans","canonical","payment","invoice"])
    assert.equal(isBillingAccountInScope(new URLSearchParams({[key]:"1"})),true,key);
  assert.equal(isBillingAccountInScope(new URLSearchParams()),true);
  const response=featureStandbyResponse();
  assert.equal(response.status,404);
  assert.equal(response.headers.get("Cache-Control"),"no-store");
  assert.equal((await response.json()).code,"FEATURE_STANDBY");
});
