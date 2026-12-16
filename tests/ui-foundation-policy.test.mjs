import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {lintCss,lintPalette,lintSource,contrast} from "../scripts/check-ui-foundation.mjs";
import {foundationPaths,isFoundationPath} from "../scripts/visual-foundation-scope.mjs";
const path="src/ui/primitives/button.css",known=new Set(["--ui-color-brand","--ui-space-2"]);
const body=css=>"@layer primitives { .ui-button { "+css+" } }";
for(const [name,css,expected] of [
 ["fixed color","color:#fff","literal color"],["named color","color:tomato","appearance literal"],["spacing","padding:13px","literal visual"],["important","color:var(--ui-color-brand)!important","important"],["old token","color:var(--vt-blue)","legacy token"],["unknown token","gap:var(--ui-space-madeup)","undefined token"]
])test(name,()=>assert(lintCss(path,body(css),known).some(x=>x.includes(expected))));
for(const [name,css] of [
 ["unlayered",".ui-button{padding:0}"],["ID","@layer primitives{#id{padding:0}}"],["element","@layer primitives{button{padding:0}}"],["DOM dependency","@layer primitives{.ui-button > .ui-label{padding:0}}"],["legacy class","@layer primitives{.vt-button{padding:0}}"],["breakpoint","@layer primitives{@media(max-width:780px){.ui-button{padding:0}}}"]
])test(name,()=>assert(lintCss(path,css,known).length>0));
test("tokenized CSS accepted",()=>assert.deepEqual(lintCss(path,body("color:var(--ui-color-brand);padding:var(--ui-space-2)"),known),[]));
test("screens do not style appearance",()=>assert(lintCss("tests/fixtures/ui-foundation.css","@layer screens {.sc-x{color:var(--ui-color-brand)}}",known).some(x=>x.includes("appearance in screen"))));
test("inline and foreign dependencies rejected",()=>{
 assert(lintSource("src/ui/primitives/button.tsx",'import x from "unapproved-ui"; export function X(){return <button style={{color:"red"}}/>}').errors.length>=2);
 assert(lintSource("src/ui/primitives/button.tsx",'export function X(){return <button className="vt-button"/>}').errors.length);
});
test("only exact foundation paths are admitted",()=>{assert(isFoundationPath("src/ui/tokens.css"));assert(!isFoundationPath("src/ui/primitives/renamed-legacy.css"));assert(!isFoundationPath("src/ui/vitrina/tokens.css"));assert.equal(new Set(foundationPaths).size,foundationPaths.length);});
test("contrast positive and negative",()=>{
 const original=readFileSync(new URL("../src/ui/tokens.css",import.meta.url),"utf8");
 const good=lintPalette(original);assert.deepEqual(good.errors,[]);
 assert(lintPalette(original.replace(/--ui-color-brand: #[0-9a-f]{6}/i,"--ui-color-brand: #eeeeee")).errors.some(x=>x.includes("contrast")));
 assert.equal(contrast("#ffffff","#000000"),21);
});

test("structural grid fractions and semantic success tokens remain legitimate",()=>{
 const k=new Set(["--ui-color-success-bg"]);
 assert.deepEqual(lintCss("src/ui/primitives/surface.css","@layer primitives {.ui-card{background:var(--ui-color-success-bg);grid-template-columns:1fr 4fr;border-collapse:collapse}}",k),[]);
 assert(lintCss(path,body("padding:4fr"),known).length);
});
