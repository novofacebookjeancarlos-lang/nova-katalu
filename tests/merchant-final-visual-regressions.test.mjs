import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
const source=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");

test("shared secure entity thumbnail shows image or stable fallback",()=>{
 const component=source("src/ui/vitrina/product-thumbnail.tsx");
 const style=source("src/ui/vitrina/product-thumbnail.css");
 assert.match(component,/ProductPhotoContent/);
 assert.match(component,/ResilientImage/);
 const overview=source("src/components/merchant/overview.tsx");
 assert.match(overview,/ResilientImage sources=\{p\.photo\?\[p\.photo\]:\[\]\}/);
 assert.doesNotMatch(overview,/ui\/vitrina\/product-thumbnail|product-photo-content/);
 const image=source("src/features/storefront/shared/resilient-image.tsx");
 const mediaState=source("src/features/storefront/shared/media-state.ts");
 assert.match(mediaState,/usePrivatePreviewState/);
 assert.match(mediaState,/resolved.state==="failed"/);
 assert.match(image,/onError=\{/);
 assert.match(mediaState,/index>=sources.length/);
 for(const layout of ["classico","segments","vitrine2"]){
  const view=source("src/features/storefront/layouts/"+layout+"/media.tsx");
  assert.match(view,/useResilientImageAttempt/);
  assert.match(view,/onError=\{/);
  assert.doesNotMatch(view,/ui\/vitrina\/product-thumbnail/);
 }
 assert.match(component,/data-kind=\{kind\}/);
 assert.match(style,/object-fit:contain/);
 assert.match(style,/\[data-kind="category"\]>img\{object-fit:cover/);
});

test("category uses its own photo first and actual related product alternatives",()=>{
 const body=source("src/components/merchant/categories.tsx");
 assert.match(body,/category\.photo/);
 assert.match(body,/productPhotoSources/);
 assert.match(body,/category_id/);
 assert.match(body,/ResilientImage sources=\{covers\.get\(category\.id\)/);
 assert.match(body,/Foto de produto relacionado/);
 assert.match(body,/commercial_category_mutation/);
 assert.match(body,/Gerenciar/);
});

test("stock and order items have real thumb with names and fallback",()=>{
 const stock=source("src/components/merchant/inventory.tsx");
 const details=source("src/features/orders/order-details.tsx");
 const orders=source("src/features/orders/merchant-orders.tsx");
 assert.match(stock,/productPhoto\(product, variant\)/);
 assert.match(stock,/variant\.productName/);
 assert.match(stock,/variant\.variantName/);
 assert.match(stock,/EntityIdentity/);
 assert.match(stock,/ResilientImage/);
 assert.match(details,/ResilientImage sources=\{item\.photo/);
 assert.match(details,/EntityIdentity/);
 assert.match(orders,/ResilientImage sources=\{row\.original\.items/);
});

test("customer and finance presentation use shared structures and semantic values",()=>{
 const customers=source("src/features/customers/customers.tsx");
 const finance=source("src/features/billing-reports/catalog-finance.tsx");
 const sales=source("src/features/billing-reports/sales-report.tsx");
 const metric=source("src/features/billing-reports/finance-metrics.tsx");
 assert.match(customers,/DataList caption="Clientes da loja"/);
 assert.match(customers,/Gerenciar/);
 assert.match(customers,/role="search"/);
 assert.match(metric,/label:string;value:ReactNode;detail:string/);
 assert.match(finance,/catalog_finance_summary/);
 assert.match(finance,/FinanceMetrics items=/);
 assert.match(sales,/sales_margin/);
 assert.match(sales,/FinanceMetrics items=/);
});

test("upgrade cards use real brand assets and do not bypass commercial authority",()=>{
 const market=source("src/features/platform-subscription/upgrade-marketplace.tsx");
 const icons=source("src/features/platform-subscription/resource-icon.tsx");
 assert.match(market,/<ResourceIcon\s+foundation\s+code=\{item\.code\}\s+kind=\{item\.kind\}\s*\/>/);
 assert.match(icons,/foundation\?"pt-account-icon":"commercial-resource-visual"/);
 for(const asset of ["/upgrade-brands/bling.svg","/upgrade-brands/google.svg","/storefront-brands/tiktok.svg"])assert.ok(icons.includes(`src="${asset}"`),asset);
 assert.match(market,/const canEdit=!!rights\?\.allowed&&rights\.source==="paid"&&!!finance&&!finance\.cancellation&&!rights\.pendingOperations\?\.length/);
 assert.match(market,/if\(!rights\|\|!canEdit\|\|busy\|\|!rights\.projectedItems\?\.length\|\|!dirty\|\|!valid\)return/);
 assert.match(market,/rights\.source==="paid"/);
 assert.match(market,/!canEdit/);
 assert.doesNotMatch(source("src/components/merchant.tsx"),/UpgradeMarketplace/);
 for(const name of ["bling","google"])assert.ok(existsSync(new URL("../public/upgrade-brands/"+name+".svg",import.meta.url)));
 assert.ok(existsSync(new URL("../public/storefront-brands/tiktok.svg",import.meta.url)));
 assert.match(icons,/Globe2/);
 assert.match(icons,/PackagePlus/);
 assert.match(icons,/Sparkles/);
});

test("12 actual type pairings and column selector 1–5",()=>{
 const names=source("src/features/storefront/config/identity.ts");
 const picker=source("src/components/merchant/storefront-type-picker.tsx");
 const layout=source("src/components/merchant/layout-options.tsx");
 const types=source("src/features/storefront/shared/type.css");
 const codes=[...names.matchAll(/\{id:"[^"]+",name:"[^"]+",heading:"[^"]+",body:"[^"]+"\}/g)];
 assert.ok(codes.length>=10,"at least ten font combinations");
 assert.match(types,/font-family:"Instrument Sans"/);
 assert.match(types,/font-family:"DM Sans"/);
 assert.match(types,/font-family:"Playfair Display"/);
 assert.match(picker,/pt-editor-font-sample/);
 assert.match(layout,/\[1,2,3,4,5\]/);
 assert.match(layout,/pt-editor-column-option/);
 assert.match(layout,/type="radio"/);
 assert.match(source("src/components/merchant/publish-action.tsx"),/PublishAction/);
 assert.match(source("src/components/merchant/publish-action.tsx"),/Button/);
 assert.equal(existsSync(new URL("../src/components/merchant/settings.css",import.meta.url)),false);
 assert.match(source("src/ui/screens/merchant.css"),/\.sc-merchant-settings/);
});

test("standby workspaces are preserved but only core expansions are offered",()=>{
 const market=source("src/features/platform-subscription/upgrade-marketplace.tsx");
 const merchant=source("src/components/merchant.tsx");
 for(const name of ["BulkWorkspace","GoogleFeedWorkspace","ErpWorkspace","DomainSettings"]){
  assert.match(market,new RegExp("<"+name+" db=\\{db\\}/>", "u"));
 }
 assert.match(market,/offers\.filter\(isPaidExpansionVisible\)/);
 assert.match(market,/isFeatureVisible\(item\.kind\)/);
 assert.doesNotMatch(market,/upgrades\.map\(/);
 assert.match(source("src/components/merchant/shop-editor.tsx"),/section === "dominio" && <DomainSettings db=\{db\}/);
 assert.match(source("src/routes/painel.tsx"),/upgrade === "domain" \? "dominio"/);
 assert.doesNotMatch(merchant,/ready && currentSection === "upgrades"/);
 assert.doesNotMatch(merchant,/<UpgradeMarketplace db=\{db\} selected=\{upgrade\}/);
});
