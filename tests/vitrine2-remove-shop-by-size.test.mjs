import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");

test("Vitrine V2 has no shop-by-size section or size-based home filter",()=>{
 const home=read("src/features/storefront/layouts/vitrine2/home.tsx");
 const css=read("src/features/storefront/layouts/vitrine2/home.css");
 assert.doesNotMatch(home,/Compre por tamanho|showSizePicker|sizeTitle|setSize\(|v2-sizes|const sizes =|hasSize =/);
 assert.doesNotMatch(css,/v2-sizes/);
 assert.match(home,/\{results\.map\(card\)\}/,"product list still renders all search results");
 assert.match(home,/Compre por categoria/,"category navigation remains");
 assert.match(home,/showCollectionTiles/,"collection rails remain");
});

test("Vitrine V2 editor and catalog schema no longer advertise removed size selector",()=>{
 for(const path of [
  "src/components/merchant/vitrine2-sections-editor.tsx",
  "src/features/storefront/config/layout-settings.ts",
  "src/features/storefront/config/schema.ts",
 ]){
  const source=read(path);
  assert.doesNotMatch(source,/sizeTitle|showSizePicker|Mostrar escolha por tamanho|Título da seção de tamanhos/,path);
 }
});

test("variant sizes remain available on the product detail page",()=>{
 const detail=read("src/features/storefront/layouts/vitrine2/detail.tsx");
 assert.match(detail,/useProductDetailState\(product,requested\)/);
 assert.match(read("src/features/storefront/shared/product-detail-state.ts"),/variantChoices\(product\.variants,id\)/);
 assert.match(read("src/features/storefront/shared/variant-axes.ts"),/const axes=fashionAxes\(variants\)/);
 assert.match(read("src/features/storefront/shared/variant-axes.ts"),/Tamanho/);
 assert.match(detail,/changeVariant/);
});
