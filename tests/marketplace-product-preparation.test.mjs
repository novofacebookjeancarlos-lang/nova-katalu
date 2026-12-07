import test from "node:test";
import assert from "node:assert/strict";
import {reviewProductBasics} from "../src/features/marketplace/product-preparation.ts";
const item={id:"p1",name:"Camiseta",visible:true,description:"Algodão",category_id:"cat",photos:["fixture-photo"],price_cents:2000,variants:[{price_cents:null}]};
test("review basic fields only, hidden products excluded, zero and null not confused",()=>{
 const result=reviewProductBasics([item,{...item,id:"p2",photos:[],category_id:null,description:"",price_cents:0},{...item,id:"p3",visible:false}]);
 assert.equal(result.total,2);assert.equal(result.withoutBasicIssues,1);
 assert.deepEqual(result.pending,[{id:"p2",name:"Camiseta",missing:["photo","description","category","price"]}]);
});
test("sale and variant price are checked without changing the input",()=>{
 const product={...item,sale_price_cents:0,variants:[{price_cents:500}]};
 assert.deepEqual(reviewProductBasics([product]).pending[0].missing,["price"]);
 assert.equal(product.sale_price_cents,0);
 assert.deepEqual(reviewProductBasics([{...item,variants:[{price_cents:-1}]}]).pending[0].missing,["price"]);
 assert.deepEqual(reviewProductBasics([]),{total:0,withoutBasicIssues:0,pending:[]});
});
