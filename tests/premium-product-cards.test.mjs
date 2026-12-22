import test from "node:test";
import assert from "node:assert/strict";
import {cardAvailability} from "../src/features/storefront/layouts/premium-masculino/card-model.ts";
import {railMedia} from "../src/features/storefront/layouts/premium-masculino/rail-media.ts";
import {displayPriceFacts} from "../src/features/storefront/shared/display-price.ts";

const variant=(id,stock,Cor,Tamanho)=>({id,stock,label:Cor+" / "+Tamanho,attributes:{Cor,Tamanho},price_cents:null});
const product={id:"tee",name:"Camiseta",description:"",photos:["/front.webp","/back.webp"],rail_views:[{front:"/front.webp",back:"/back.webp",hanger:true}],price_cents:10000,sale_price_cents:7500,variants:[variant("1",2,"Preto","G"),variant("2",1,"Off White","P"),variant("3",0,"Vermelho","GG"),variant("4",1,"Preto","M")]};
test("cards show only deduplicated in-stock colors and correctly sorted sizes",()=>{
 assert.deepEqual(cardAvailability(product),{inStock:true,colors:[{value:"Preto",swatch:"#171717"},{value:"Off White",swatch:"#f8f5ec"}],sizes:["P","M","G"]});
 assert.deepEqual(cardAvailability({...product,variants:product.variants.map(v=>({...v,stock:0}))}),{inStock:false,colors:[],sizes:[]});
});
test("back face is available only with classified actual media",()=>{
 assert.equal(railMedia(product).back,"/back.webp");
 assert.equal(railMedia({...product,rail_views:[]}).back,null);
 assert.equal(railMedia({...product,photos:["/front.webp"]}).back,null);
});
test("card promotion respects actual catalog prices and merchant visibility",()=>{
 const visible=displayPriceFacts(product,{showPromotion:true});
 assert.equal(visible.promotion,true);assert.equal(visible.shown,7500);
 assert.equal(displayPriceFacts(product,{showPromotion:false}).promotion,false);
 assert.equal(displayPriceFacts(product,undefined),null);
});
