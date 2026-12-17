import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {test} from "node:test";
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const tokens=read("src/ui/vitrina/tokens.css");
const scope=tokens.split(':where([data-admin-appearance="tailadmin"]){')[1].split("\n}")[0];
const boundary=tokens.split(':where([data-admin-appearance="tailadmin"]) :where([data-layout-boundary],[data-layout-bag],[data-zoom-owner]){')[1].split("\n}")[0];
const palette=Object.fromEntries([...tokens.slice(0,tokens.indexOf("/* F04 —")).matchAll(/(--vt-[\w-]+):\s*([^;{}]+);/g),...scope.matchAll(/(--vt-[\w-]+):\s*([^;{}]+);/g)].map(m=>[m[1],m[2].trim()]));
function resolve(color){
 const alias=/^var\((--vt-[\w-]+)\)$/.exec(color);
 if(alias)return resolve(palette[alias[1]]);
 assert.match(color,/^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/i);
 return color.length===4?"#"+[...color.slice(1)].map(c=>c+c).join(""):color;
}
function luminance(color){
 const hex=resolve(color);
 const values=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
 return values[0]*.2126+values[1]*.7152+values[2]*.0722;
}
const ratio=(a,b)=>{const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);};
const verify=(fg,bg,min=4.5)=>{const result=ratio(palette[fg],palette[bg]);assert.ok(result>=min,`${fg} / ${bg}: ${result.toFixed(3)} < ${min}`);};
const surfaces=["--vt-surface","--vt-canvas","--vt-surface-alt","--vt-blue-tint"];
test("TailAdmin text, selected states, control boundaries and focus retain WCAG AA contrast",()=>{
 for(const surface of surfaces){
  for(const text of ["--vt-ink","--vt-muted","--vt-subtle","--vt-action-ink"])verify(text,surface);
  for(const component of ["--vt-line-strong","--vt-focus"])verify(component,surface,3);
 }
 verify("--vt-surface","--vt-blue");
 verify("--vt-surface","--vt-blue-hover");
 for(const kind of ["success","warning","danger"]){verify(`--vt-${kind}`,`--vt-${kind}-surface`);verify(`--vt-${kind}`,"--vt-surface");}
 assert.equal(palette["--vt-blue"],"#465fff","primary TailAdmin color remains unchanged");
});
test("Selected import steps and tinted administrative text use the high-contrast action ink",()=>{
 const importer=read("src/components/merchant/catalog-import.tsx");
 assert.match(importer,/aria-current=\{!backup\?"step":undefined\}/);
 assert.match(importer,/aria-current=\{backup\?"step":undefined\}/);
 const ui=Object.fromEntries([...read("src/ui/tokens.css").matchAll(/(--ui-color-[\w-]+):\s*(#[\da-f]{6});/gi)].map(m=>[m[1],m[2]]));
 assert.ok(ratio(ui["--ui-color-info"],ui["--ui-color-info-bg"])>=4.5,"Active import step meets AA");
 assert.match(read("src/ui/primitives/surface.css"),/\.ui-badge\[data-tone="info"\][^{]*\{[^}]*background:var\(--ui-color-info-bg\);\s*color:var\(--ui-color-info\)/);
 assert.match(read("src/features/control/design-system.css"),/\.design-gallery-secondary\{[^}]*background:var\(--vt-blue-tint\)[^}]*color:var\(--vt-blue-hover\)/);
 assert.doesNotMatch(read("src/ui/vitrina/motion/interactions.css"),/\.merchant-content\s+\.km-tab-track/);
 assert.match(read("src/ui/primitives/navigation.css"),/\.ui-tab\[aria-selected="true"\]\s*\{[^}]*color:var\(--ui-color-brand\)/);
 assert.match(read("src/ui/screens/merchant.css"),/\.pt-merchant-settings-tabs button\[aria-selected="true"\]\s*\{[^}]*background:var\(--ui-color-brand-soft\)[^}]*color:var\(--ui-color-brand\)/);
 for(const surface of ["--ui-color-brand-soft","--ui-color-surface","--ui-color-canvas"])assert.ok(ratio(ui["--ui-color-brand"],ui[surface])>=4.5,"Selected administrative tabs meet AA on "+surface);
 assert.match(read("src/ui/vitrina/primitives.css"),/\.vt-tab-list button\[aria-selected="true"\]\{color:var\(--vt-action-ink,var\(--vt-blue\)\)/);
});
test("Search landmarks have distinct accessible names, separate from input labels",()=>{
 const navigation=read("src/components/merchant/navigation.tsx");
 const customers=read("src/features/customers/customers.tsx");
 assert.match(navigation,/<form\b(?=[^>]*\brole="search")(?=[^>]*\baria-label="Navegação por seções do painel")(?=[^>]*\bdata-admin-search\b)[^>]*>/);
 assert.match(navigation,/<input\b(?=[^>]*\bref=\{field\})(?=[^>]*\baria-label="Buscar no painel")(?=[^>]*\bclassName="pt-shell-search-input")[^>]*>/);
 assert.match(customers,/<WorkspaceForm role="search" aria-label="Busca de clientes da loja"/);
 assert.match(read("src/ui/patterns/admin-shell.css"),/\.pt-shell-search-input\s*\{[^}]*border:var\(--ui-border-width\) solid var\(--ui-color-control-border\)/);
 const uiTokens=read("src/ui/tokens.css");
 const control=/--ui-color-control-border:\s*(#[\da-f]{6});/i.exec(uiTokens),canvas=/--ui-color-canvas:\s*(#[\da-f]{6});/i.exec(uiTokens);
 assert.ok(control&&canvas,"search control and canvas tokens must exist");
 assert.ok(ratio(control[1],canvas[1])>=3,"search boundary must meet non-text contrast");
 assert.match(read("src/styles.css"),/:where\(\[data-admin-appearance="tailadmin"\]\) :is\(input,textarea\)::placeholder\{color:var\(--vt-muted\);opacity:1\}/);
});
test("New administrative action token is scoped and reset at every storefront boundary",()=>{
 assert.match(scope,/--vt-action-ink:var\(--vt-blue-hover\);/);
 assert.match(boundary,/--vt-action-ink:var\(--vt-platform-blue\);/);
 for(const token of ["muted","subtle","line-strong"]){assert.match(boundary,new RegExp(`--vt-${token}:var\\(--vt-platform-${token}\\);`));}
 assert.doesNotMatch(tokens.slice(0,tokens.indexOf("/* F04 —")),/--vt-action-ink:/);
});

test("Shared empty results are text, never a heading level chosen by typography",()=>{
 const primitives=read("src/ui/vitrina/primitives.tsx");
 const empty=primitives.slice(primitives.indexOf("export function EmptyMessage"),primitives.indexOf("type LayoutProps"));
 assert.match(empty,/<strong>\{title\}<\/strong>/);
 assert.doesNotMatch(empty,/<h[1-6]\b/);
 for(const [path,style] of [["src/features/orders/merchant-orders.tsx","orders-empty"],["src/components/merchant/products.tsx","products-empty"]]){
  assert.ok(read(path).includes('<State kind="empty"'),style);
  assert.doesNotMatch(read("src/ui/primitives/surface.tsx").split("export function State")[1].split("export function Loading")[0],/<h[1-6]\b/);
 }
});
test("Variant summary belongs to the named fieldset and is not a skipped heading",()=>{
 assert.match(read("src/components/merchant/product-form.tsx"),/<legend[^>]*>Combinações<\/legend>/);
 const editor=read("src/components/variant-editor.tsx");
 assert.match(editor,/<p className="ui-muted">Combinações/);
 assert.doesNotMatch(editor,/<h[1-6]>Combinações/);
});
test("Named product thumbnails use the canonical decorative-label component",()=>{
 const thumbnail=read("src/ui/vitrina/product-thumbnail.tsx");
 const label=thumbnail.slice(thumbnail.indexOf("export function ProductThumbnailLabel"));
 assert.match(label,/<ProductThumbnail src=\{src\} sources=\{sources\} alt=""/);
 const products=read("src/components/merchant/products.tsx");
 assert.match(products,/<EntityIdentity image=\{<ResilientImage sources=\{productPhotoSources\(product\)\} alt=""/);
 assert.doesNotMatch(products,/<ProductThumbnail[^>]*alt=\{product\.name\}/);
});

test("Control Registry requires contextual names for both table and pagination",()=>{
 const registry=read("src/features/control/views.tsx");
 assert.match(registry,/Registry\(\{label,rows,columns,empty/);
 assert.match(registry,/role="table" aria-label=\{label\}/);
 assert.ok(registry.includes('aria-label={`Paginação: ${label}`}'));
 assert.doesNotMatch(registry,/aria-label="Paginação dos registros"/);
 const usage=read("src/features/control/insights.tsx");
 for(const name of ["Clientes com maior uso","Lojas com mais imagens"])assert.ok(usage.includes('<Registry label="'+name+'"'));
});
test("Visual journeys collect accessibility failures before their mandatory final assertions",()=>{
 const control=read("tests/ui-control.cjs");
 assert.match(control,/recordViolations\(width,label,issues\)/);
 assert.match(control,/await collectCase\(width,"control-"\+area/);
 assert.match(control,/assert.deepEqual\(failures,\[\],"Todas as verificações do Control/);
 const workflow=read(".github/workflows/visual-authority-gate.yml");
 for(const name of ["Control expandido nas três larguras restantes","Validar o checkout público","Comparação visual automática com tolerância e justificativas"]){
  assert.ok(workflow.includes("- name: "+name+"\n        if: ${{ !cancelled() }}"));
 }
});

test("Control access actions retain white text AA during press and busy feedback",()=>{
 const login=read("src/features/control/login.tsx");
 const restricted=read("src/features/control/index.tsx");
 const prim=read("src/ui/vitrina/primitives.tsx"),css=read("src/ui/vitrina/primitives.css");
 assert.match(login,/<ActionButton className="ca-submit"[^>]*busy=\{busy\}/);
 assert.match(prim,/data-vt-action="" data-variant=\{variant\} data-state=\{state\}/);
 assert.match(css,/\[data-vt-action\]\[data-variant=primary\]\[data-state=busy\]\{background:var\(--vt-primary-bg,var\(--vt-blue\)\);color:var\(--vt-primary-fg,var\(--vt-on-primary,#fff\)\)/);
 assert.match(css,/body\[data-platform-controls\] \[data-vt-ripple-layer\]\{display:none\}/);
 assert.match(restricted,/<RippleButton className="ca-submit" rippleColor="var\(--vt-ink\)"/);
 const base=resolve(palette["--vt-blue"]),ripple=resolve(palette["--vt-ink"]);
 assert.ok(ratio("#ffffff",base)>=4.5);
 assert.ok(ratio("#ffffff",palette["--vt-blue-hover"])>=4.5);
 const mix=(a,b,alpha)=>"#"+[1,3,5].map(i=>Math.round(parseInt(a.slice(i,i+2),16)*(1-alpha)+parseInt(b.slice(i,i+2),16)*alpha).toString(16).padStart(2,"0")).join("");
 assert.match(read("src/ui/vitrina/motion/interactions.css"),/\.km-ripple\{[^}]*opacity:\.3;/);
 for(let step=0;step<=30;step++)assert.ok(ratio("#ffffff",mix(base,ripple,step/100))>=4.5);
});
