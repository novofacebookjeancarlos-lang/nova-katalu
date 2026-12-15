import test from "node:test";
import assert from "node:assert/strict";
import postcss from "postcss";
import {layerLegacy,layerOrder} from "../scripts/legacy-css-layer.ts";
test("wraps legacy rules, keeps existing layers and exact declarations including important",()=>{
 const original='@import url("https://example.invalid/font.css");@layer base{button{color:blue}}.old{color:red!important}@media(max-width:600px){.old{color:green}}@font-face{font-family:Example;src:url("font.woff2")}@scope (.old){button{padding:7px}}';
 const root=postcss.parse(original),before=[];root.walkDecls(d=>before.push([d.prop,d.value,!!d.important]));
 layerLegacy(root);const after=[];root.walkDecls(d=>after.push([d.prop,d.value,!!d.important]));
 assert.deepEqual(after,before);assert.equal(root.nodes[0].params,layerOrder);
 assert(root.nodes.some(n=>n.name==="import"));assert(root.nodes.some(n=>n.name==="layer"&&n.params==="base"));
 assert.equal(root.nodes.filter(n=>n.name==="layer"&&n.params==="legacy").length,2);
 assert(!root.nodes.some(n=>n.type==="rule"||n.name==="media"||n.name==="scope"));
 const once=root.toString();layerLegacy(root);assert.equal(root.toString(),once);
});
