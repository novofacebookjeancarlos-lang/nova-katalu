import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const root=read("src/routes/__root.tsx"),style=read("src/styles.css");
const prim=read("src/ui/vitrina/primitives.tsx"),primCss=read("src/ui/vitrina/primitives.css");
test("One CSS entry and one shared visual authority",()=>{
 assert.equal([...root.matchAll(/rel:\s*"stylesheet"/g)].length,1);
 for(const name of ["features/storefront/shared/type","ui/vitrina/tokens","ui/vitrina/select","styles/merchant-tables","ui/vitrina/primitives","styles/brand"])
  assert.equal(style.split('@import "./'+name+'.css";').length-1,1,name);
 assert.doesNotMatch(prim,/import\s+["']\.\/primitives\.css["']/);
});
test("All Panel children have spacing, including heading and action",()=>{
 assert.match(prim,/\["vt-card","vt-panel",className\]/);
 assert.match(primCss,/\.vt-panel\{display:grid;align-content:start;gap:var\(--vt-space-4\)\}/);
 assert.match(primCss,/\.vt-panel>\.vt-card-header\{margin-block-end:0\}/);
 assert.doesNotMatch(read("src/features/commercial-ui/commercial-ui.css"),/\.vt-panel>\.commercial-action-bar\{margin-top:0\}/);
 assert.doesNotMatch(read("src/features/commercial-ui/commercial-ui.css"),/\.commercial-action-bar\{[^}]*margin-top/);
});
test("Customer UI never repeats the status icon or exposes raw offer codes",()=>{
 assert.doesNotMatch(read("src/routes/checkout.tsx"),/<InlineStatus tone="success"><CheckCircle2/);
 const finance=read("src/features/commercial-ui/merchant-finance.tsx");
 assert.match(finance,/commercialOfferName\(line\.offerCode\)/);
 assert.match(finance,/commercialPaymentStatusLabel\(i\.provider_status\)/);
 assert.match(finance,/commercial-section-title/);
});
