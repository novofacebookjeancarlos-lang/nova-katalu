import {test} from "node:test";
import assert from "node:assert/strict";
import {defaultSelection,encodeSelection,decodeSelection,nextSelection,
 previewHref,restorePreview,selectionForMode} from "../src/features/platform-subscription/personalized-pricing/selection.ts";
test("seleção só transporta modalidade, não preço ou limite negociável",()=>{
 assert.deepEqual(defaultSelection,{tipo:"catalogo",faixaProdutos:100,faixaFotos:5});
 assert.equal(encodeSelection(defaultSelection),"catalog");
 assert.equal(encodeSelection(selectionForMode("loja")),"storefront");
 assert.deepEqual(decodeSelection("storefront"),selectionForMode("loja"));
 assert.equal(decodeSelection("loja.500.10"),undefined);
 assert.equal(decodeSelection("plan-v1"),undefined);
 assert.match(previewHref("/acesso",selectionForMode("loja")),/plano=storefront/);
 assert.equal(nextSelection(defaultSelection,"products"),undefined);
 assert.equal(restorePreview("{}",Date.now()),undefined);
});
