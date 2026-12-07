import test from "node:test";
import assert from "node:assert/strict";
import {convertCss} from "../scripts/ui-css-codemod.mjs";

test("codemod: converte distâncias com regra objetiva e preserva sintaxe",()=>{
 const css=".vt-check{gap:10px;padding:14px 5px;margin-top:.65rem;border-radius:9px;font-size:13px;color:var(--vt-ink)}";
 const r=convertCss(css,"src/components/merchant/overview.css","panel",[]);
 assert.match(r.output,/gap:var\(--vt-space-3\)/);
 assert.match(r.output,/padding:var\(--vt-space-4\) var\(--vt-space-1\)/);
 assert.match(r.output,/margin-top:var\(--vt-space-3\)/);
 assert.match(r.output,/border-radius:var\(--vt-radius-md\)/);
 assert.match(r.output,/font-size:var\(--vt-text-sm\)/);
 assert.match(r.output,/color:var\(--vt-ink\)/);
 assert.equal(r.changes.length,5);
});
test("codemod: usa passos da escala no empate",()=>{
 const css=".vt-x{margin:6px 7px 9px 18px}";
 const {output}=convertCss(css,"src/features/control/reports.css","control",[]);
 assert.match(output,/margin:var\(--vt-space-2\) var\(--vt-space-2\) var\(--vt-space-2\) var\(--vt-space-4\)/);
});
test("vitrine preserva branding de fonte e raio",()=>{
 const css=".shop{gap:7px;font-size:.65rem;border-radius:9px;color:var(--shop-accent)}";
 const {output}=convertCss(css,"src/features/storefront/shared/store.css","storefront",[]);
 assert.match(output,/gap:var\(--vt-space-2\)/);
 assert.match(output,/font-size:\.65rem/);
 assert.match(output,/border-radius:9px/);
 assert.match(output,/color:var\(--shop-accent\)/);
});
test("exceção só é aceita com justificativa",()=>{
 const css=".vt-x{padding:14px}";
 assert.throws(()=>convertCss(css,"src/features/control/reports.css","control",[{file:"src/features/control/reports.css",property:"padding",value:"14px",reason:"sem"}]),/justificativa/);
 const {output}=convertCss(css,"src/features/control/reports.css","control",[{file:"src/features/control/reports.css",property:"padding",value:"14px",reason:"A geometria fica fixa por exigência de fornecedor homologado."}]);
 assert.match(output,/padding:14px/);
});
