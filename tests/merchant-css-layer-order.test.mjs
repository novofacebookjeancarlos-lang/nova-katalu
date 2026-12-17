import {test} from "node:test";
import assert from "node:assert/strict";
import postcss from "postcss";
import {ensureLayerOrder,layerLegacy,layerOrder} from "../scripts/legacy-css-layer.ts";

test("independent foundation chunks declare the same layers before rules without wrapping or overriding",()=>{
 for(const layer of ["reset","tokens","primitives","patterns","screens"]){
  const css=postcss.parse("@layer "+layer+"{.ui-root{display:grid}}");
  const original=css.toString();ensureLayerOrder(css);
  assert.equal(css.first.name,"layer");assert.equal(css.first.params,layerOrder);
  assert.equal(css.last.toString(),original);
  const once=css.toString();ensureLayerOrder(css);assert.equal(css.toString(),once);
 }
});
test("legacy chunks retain existing layer order and rules",()=>{
 const css=postcss.parse(".legacy-control{display:block}");
 layerLegacy(css);
 assert.equal(css.first.params,layerOrder);
 assert.equal(css.last.params,"legacy");assert.equal(css.last.first.selector,".legacy-control");
});
