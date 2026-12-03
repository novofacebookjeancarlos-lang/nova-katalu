import {test} from "node:test";
import assert from "node:assert/strict";
import {appendVariants,selectedVariants,boundedQuantity} from "../src/features/storefront/shared/multi-variant.ts";
const product={id:"p",name:"Camiseta",price_cents:4990,sale_price_cents:3990,photos:[],description:"",variants:[{id:"p1",label:"P",stock:3,price_cents:null},{id:"p2",label:"M",stock:5,price_cents:4590},{id:"p3",label:"G",stock:0,price_cents:null}]};
test("seleção de tamanhos preserva preço e quantidade por variante",()=>{
 const lines=selectedVariants(product,{p1:2,p2:3,p3:1});
 assert.deepEqual(lines.map(l=>[l.variant.id,l.quantity,l.unit]),[["p1",2,3990],["p2",3,4590]]);
 assert.deepEqual(appendVariants([product],{p1:1},{p1:2,p2:3}),{ok:true,cart:{p1:3,p2:3}});
});
test("inclusão é atômica, respeita estoque e itens já na sacola",()=>{
 const cart=Object.freeze({p1:2});
 for(const selection of [{p1:2,p2:3},{p2:3,p3:1},{invalid:1},{p1:0},{p2:1.5},{}]){
   assert.equal(appendVariants([product],cart,selection).ok,false);assert.deepEqual(cart,{p1:2});
 }
 assert.equal(boundedQuantity(100,5),5);assert.equal(boundedQuantity(-1,5),0);
 assert.equal(boundedQuantity(2000,5000),999);
 const large={...product,variants:Array.from({length:51},(_,i)=>({id:"v"+i,label:"V"+i,stock:1,price_cents:1}))};
 assert.equal(appendVariants([large],{},Object.fromEntries(large.variants.map(v=>[v.id,1]))).ok,false);
});
