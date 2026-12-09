import test from "node:test";
import assert from "node:assert/strict";
import {isFeatureVisible,isPaidExpansionVisible,standbyFeatures} from "../src/lib/product-scope.ts";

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
