import {test} from "node:test";
import assert from "node:assert/strict";
import {showroomProduct} from "../src/features/storefront/layouts/premium-showroom/catalog-adapter.ts";
import {premiumShowroomDemo} from "../src/features/storefront/demo/premium-showroom.ts";
import {getThemeId, premiumLayoutIds} from "../src/features/storefront/config/defaults.ts";
test("new premium is opt-in and the original ID remains intact",()=>{
 assert(premiumLayoutIds.includes("premium-masculino"));
 assert.equal(getThemeId("premium-showroom"),"premium-showroom");
 const demo=premiumShowroomDemo();
 assert.equal(demo.products.length,8);
 assert.equal(showroomProduct(demo.products[0],true).id,demo.products[0].id);
 assert.equal(showroomProduct(demo.products[3],true).kind,"jersey");
});
test("50 imported products resolve authorized front/back per variant without fabricating views or price",()=>{
 for(let i=0;i<50;i++){
 const front="f"+i,back="b"+i,black="black"+i;
 const p={id:"item-"+i,name:"Camisa de time",description:"",photos:[front,back,black],rail_views:[{front,back,hanger:true}],price_cents:9000,variants:[{id:"white",label:"Branco / P",attributes:{Cor:"Branco",Tamanho:"P"},stock:4,photo:front,price_cents:7500},{id:"black",label:"Preto / M",attributes:{Cor:"Preto",Tamanho:"M"},stock:0,photo:black,price_cents:6000}]};
 const art=showroomProduct(p,true);
 assert.equal(art.price,75);
 assert.deepEqual(art.images.Branco,{front,back,hanger:true});
 assert.equal(art.images.Preto.back,undefined);
 assert.equal(showroomProduct(p,false).price,null);
 assert.equal(showroomProduct({...p,rail_views:[{front,back:"foreign",hanger:true}]},true).images.Branco.back,undefined);
 }
});
