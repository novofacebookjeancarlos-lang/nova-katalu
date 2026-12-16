import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync,existsSync} from "node:fs";
import {join} from "node:path";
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

test("Only existing visual authority: one document, workflow and primitives module",()=>{
 assert.equal(existsSync(new URL("../docs/ui-css.md",import.meta.url)),false);
 assert.equal(existsSync(new URL("../src/ui/vitrina/layout.tsx",import.meta.url)),false);
 assert.equal(existsSync(new URL("../src/ui/vitrina/layout.css",import.meta.url)),false);
 assert.equal(existsSync(new URL("../.github/workflows/ui-css-evidence.yml",import.meta.url)),false);
 for(const key of ["PageShell","Section","Stack","Cluster","Card","ActionBar","StatGrid","Alert"])
  assert.match(prim,new RegExp("export (?:function|const) "+key+"\\b"),key);
 assert.match(read("docs/fundacao/eva/ui-css-authority.md"),/Gate de CSS/);
});
test("No second palette aliases remain in platform stylesheets",()=>{
 const dir=new URL("../src",import.meta.url).pathname;
 const walk=p=>readdirSync(p,{withFileTypes:true}).flatMap(entry=>entry.isDirectory()?walk(join(p,entry.name)):/\.(?:css|tsx?|html)$/.test(entry.name)?[join(p,entry.name)]:[]);
 const obsolete=/var\(\s*--(?:ref-[\w-]+|canvas|surface|text|muted|line|accent|control|success|warning|danger)\b/;
 for(const file of walk(dir))assert.doesNotMatch(readFileSync(file,"utf8"),obsolete,file);
 assert.doesNotMatch(read("src/ui/vitrina/tokens.css"),/^\s*--(?:ref-[\w-]+|canvas|surface|text|muted|line|accent)\s*:/m);
});


test("Shared thumbnail and horizontal scroll are defined by their existing visual owners",()=>{
 const catalog=read("src/ui/patterns/layout.css");
 assert.equal(existsSync(new URL("../src/components/merchant/catalog-operations.css",import.meta.url)),false);
 assert.match(catalog,/\.pt-entity-thumb\s*\{[^}]*flex:none/);
 const thumbnail=read("src/ui/vitrina/product-thumbnail.css");
 assert.match(thumbnail,/\.product-thumbnail\{[^}]*flex:none/);
 assert.match(primCss,/\.vt-table-scroll\{[^}]*max-width:100%;overflow-x:auto/);
 assert.doesNotMatch(catalog,/\.product-thumbnail\s*\{[^}]*flex\s*:\s*none/);
 assert.doesNotMatch(catalog,/\.vt-table-scroll\s*\{[^}]*(?:overflow-x\s*:\s*auto|max-width\s*:\s*100%)/);
});


test("Form grid geometry has one shared owner, with explicit mobile collapse",()=>{
 const tables=read("src/styles/merchant-tables.css");
 assert.doesNotMatch(tables,/(?:^|\n)\s*\.form-grid\s*\{/);
 assert.match(style,/\.form-grid\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\);gap:var\(--vt-space-4\);align-items:end\}/);
 assert.match(style,/@media\(max-width:780px\)\{[^\n]*\.form-grid\{grid-template-columns:1fr\}/);
});
