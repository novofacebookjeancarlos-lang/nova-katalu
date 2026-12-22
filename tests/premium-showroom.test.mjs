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

test("football demo preserves 20 paired photos and 100 canonical variants",async()=>{
 const {footballDemo}=await import("../src/features/storefront/demo/football.ts");
 const catalog=footballDemo();
 assert.equal(catalog.products.length,20);
 assert.equal(catalog.products.reduce((sum,p)=>sum+p.variants.length,0),100);
 for(const p of catalog.products){
  const art=showroomProduct(p,true);
  assert.equal(art.real,true);
  assert.equal(art.kind,"jersey");
  assert.equal(Object.values(art.images)[0].front,p.photos[0]);
  assert.equal(Object.values(art.images)[0].back,p.photos[1]);
 }
});
test("photographic rack reserves controls space and limits inertial swipes",async()=>{
 const {rackLayout,detailLayout}=await import("../src/features/storefront/layouts/premium-showroom/lib/layout.ts");
 const {photoStart,photoWindow,photoSnapIndex,photoTurn}=await import("../src/features/storefront/layouts/premium-showroom/lib/photo-motion.ts");
 for(const [w,h] of [[360,650],[390,650],[390,844],[768,900],[900,900],[1440,900],[1920,1080]]){
  const rack=rackLayout(w,h,true),detail=detailLayout(w,h,1,true);
  assert(rack.captionTop<=h-237);
  assert(rack.gh>0&&detail.gw<=w);
  assert(photoWindow(w,rack.S)>=3);
  for(let i=0;i<20;i++){
   assert.equal(photoSnapIndex(-i*rack.S,0,rack.S,20),i);
   assert(Math.abs(photoSnapIndex(-i*rack.S,10000,rack.S,20)-i)<=2);
   assert(Math.abs(photoSnapIndex(-i*rack.S,-10000,rack.S,20)-i)<=2);
  }
 }
 assert.equal(photoStart(1),0);assert.equal(photoStart(20),2);
 assert.equal(photoTurn(0).back,0);assert.equal(photoTurn(180).back,1);
 assert(photoTurn(90).scale>0.4);assert.equal(photoTurn(90).back,0.5);
});
