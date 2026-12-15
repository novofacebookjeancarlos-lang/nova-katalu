import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {variantChoices} from "../src/features/storefront/shared/variant-axes.ts";
import {variantUnitPrice,discountFacts,detailPriceFacts,displayPriceFacts} from "../src/features/storefront/shared/display-price.ts";
const variants=[{id:"a",label:"Preto / P",stock:2,price_cents:null},{id:"b",label:"Preto / M",stock:0,price_cents:2500},{id:"c",label:"Azul / P",stock:3,price_cents:1800}];
const product={id:"p",price_cents:3000,sale_price_cents:2000,variants,photos:[],name:"Fixture"};
test("neutral variant choices preserve selected options, stock and sold-out disabling",()=>{
 const {groups,optionGroups,hasSize}=variantChoices(variants,"a");
 assert.equal(hasSize,true);assert.equal(groups,optionGroups);
 const sizes=groups.find(g=>g.key==="Tamanho").values;
 assert.equal(sizes.find(v=>v.value==="P").nextId,"a");
 assert.equal(sizes.find(v=>v.value==="M").available,false);
 assert.equal(sizes.find(v=>v.value==="M").nextId,undefined);
 assert.equal(sizes.find(v=>v.value==="M").variant.id,"b");
});
test("one price precedence and one discount calculation, distinct editorial rounding retained",()=>{
 assert.equal(variantUnitPrice(product,variants[0]),2000);
 assert.equal(variantUnitPrice(product,variants[2]),1800);
 assert.equal(discountFacts(3000,2000,true,"round").percent,33);
 assert.equal(discountFacts(3000,2000,true).savings,1000);
 assert.equal(discountFacts(3000,2000,false).promotion,false);
 assert.equal(detailPriceFacts(product,variants[0],{pixPercent:5},true).pixPercent,0);
 assert.equal(detailPriceFacts(product,variants[0],{pixPercent:5},false).pixPrice,1900);
 assert.equal(displayPriceFacts(product,{pixPercent:5,installments:3},2000).shown,1900);
});
test("all three product views depend on the same selection and price authorities",()=>{
 for(const path of ["classico/detail.tsx","segments/products.tsx","vitrine2/detail.tsx"]){
  const source=readFileSync("src/features/storefront/layouts/"+path,"utf8");
  assert.match(source,/useProductDetailState\(product,requested\)/);
  assert.match(source,/shared\/display-price/);
  assert.doesNotMatch(source,/selectedFeedVariant|fashionAxes\(|candidateRows|Math\.round\(price \*|Math\.floor\(\(regularPrice/);
 }
 for(const layout of ["classico","segments","vitrine2"]){
  const bag=readFileSync("src/features/storefront/layouts/"+layout+"/bag.tsx","utf8");
  const checkout=readFileSync("src/features/storefront/layouts/"+layout+"/checkout-form.tsx","utf8");
  assert.match(bag,/bagModel\(catalog,cart\)/);assert.doesNotMatch(bag,/cart\[variant\.id\]|\.reduce\(/);
  assert.match(checkout,/useCheckoutState\(props\)/);assert.doesNotMatch(checkout,/fetch\(|randomUUID\(/);
 }
});
