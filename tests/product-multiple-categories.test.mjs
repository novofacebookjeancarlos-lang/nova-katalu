import test from "node:test";
import assert from "node:assert/strict";
import {merchantCategoryIds} from "../src/components/merchant/types.ts";
import {productCategoryNames,inProductCategory,sharesProductCategory} from "../src/lib/product-categories.ts";
test("existing product primary and additional memberships persist without duplicate ids",()=>{
 assert.deepEqual(merchantCategoryIds({category_id:"a",product_category_links:[{category_id:"b"},{category_id:"a"},{category_id:"b"}]}),["a","b"]);
 assert.deepEqual(merchantCategoryIds({category_id:"a"}),["a"]);
 assert.deepEqual(merchantCategoryIds({category_id:"a",product_category_links:[]}),[]);
});
test("public category membership supports multiple categories and legacy fixtures",()=>{
 const product={category:"Torcedor",categories:["Torcedor","Brasileirão"]};
 assert.equal(inProductCategory(product,"Brasileirão"),true);
 assert.equal(inProductCategory(product,"Infantil"),false);
 assert.equal(sharesProductCategory(product,{category:"Brasileirão"}),true);
 assert.deepEqual(productCategoryNames({category:"Torcedor"}),["Torcedor"]);
});
