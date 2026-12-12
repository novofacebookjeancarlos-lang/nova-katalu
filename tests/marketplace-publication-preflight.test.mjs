import test from "node:test";
import assert from "node:assert/strict";
import {preflightMercadoLivrePublication} from "../src/features/marketplace/adapters/mercado_livre/publication-preflight.server.ts";
const shop="00000000-0000-4000-8000-000000000001",scope={storeId:shop,channel:"mercado_livre",environment:"sandbox",accountId:"123"};
const key="vitrina-media/"+shop+"/product/00000000-0000-4000-8000-000000000002.jpg";
const payload={variantId:"fixture-variant",productId:"fixture-product",name:"Camiseta teste",label:"Padrão",description:"fixture",priceCents:1999,
 photos:["https://app.kataluu.com.br/api/media?key="+encodeURIComponent(key)],variantPhoto:null,sku:"TEST",barcode:null,attributes:{},requestKey:"fixture-key",initialStock:0};
const config={categoryId:"MLB123",listingTypeId:"gold_special",condition:"new",attributes:[{id:"BRAND",value_name:"Fixture"},{id:"GTIN",value_name:"1234567890123"}]};
function fixture({up=false,live=false,required=false,conditional=false,denyMedia=false,status=204}={}){
 const calls=[];
 const deps={publicMediaAllowed:async(s,k)=>!denyMedia&&s===shop&&k===key,send:async req=>{
  const path=new URL(req.url).pathname;calls.push({path,method:req.method,body:req.method==="POST"?await req.json():null});
  if(path==="/users/me")return Response.json({id:123,site_id:"MLB",tags:live?[]:up?["test_user","user_product_seller"]:["test_user"]});
  if(path==="/categories/MLB123")return Response.json({id:"MLB123",children_categories:[],settings:{listing_allowed:true,status:"enabled",adult_content:false,currencies:["BRL"],buying_modes:["buy_it_now"],item_conditions:["new"],max_title_length:60,max_pictures_per_item:12,minimum_price:1,maximum_price:null}});
  if(path.endsWith("/attributes"))return Response.json([{id:"BRAND",tags:{required:true}},...(required?[{id:"MODEL",tags:{required:true}}]:[]),...(conditional?[{id:"GTIN",tags:{conditional_required:true}}]:[])]);
  if(path.endsWith("/conditional"))return Response.json({required_attributes:[{id:"GTIN"}]});
  assert.equal(path,"/items/validate");return new Response(null,{status});
 }};
 return {deps,calls};
}
test("preflight uses canonical price and zero stock, no publish route",async()=>{
 for(const up of [false,true]){
  const f=fixture({up,conditional:true});const result=await preflightMercadoLivrePublication("fixture-token",scope,payload,config,f.deps);
  assert.equal(result.validated,true);assert.equal(result.initialStock,0);
  const body=f.calls.find(x=>x.path==="/items/validate").body;assert.equal(body.price,19.99);assert.equal(body.available_quantity,0);
  assert.equal(body.currency_id,"BRL");assert.equal(body[up?"family_name":"title"],payload.name);
  assert(!f.calls.some(x=>x.path==="/items"));assert.equal(result.externalListingId,undefined);
 }
});
test("preflight rejects real seller, foreign media and missing required attributes before validator",async()=>{
 for(const opts of [{live:true},{denyMedia:true},{required:true}]){
  const f=fixture(opts);await assert.rejects(preflightMercadoLivrePublication("fixture-token",scope,payload,config,f.deps));
  assert(!f.calls.some(x=>x.path==="/items/validate"));
 }
 const f=fixture({conditional:true});
 await assert.rejects(preflightMercadoLivrePublication("fixture-token",scope,payload,{...config,attributes:config.attributes.slice(0,1)},f.deps));
 assert(!f.calls.some(x=>x.path==="/items/validate"));
 const foreign=fixture();await assert.rejects(preflightMercadoLivrePublication("fixture-token",scope,{...payload,photos:["https://untrusted.invalid/photo.jpg"]},config,foreign.deps));
});
test("validator requires documented 204, no positive-stock fallback",async()=>{
 for(const status of [200,400,429]){
  const f=fixture({status});await assert.rejects(preflightMercadoLivrePublication("fixture-token",scope,payload,config,f.deps));
  assert.equal(f.calls.filter(x=>x.path==="/items/validate").length,1);
  assert(!f.calls.some(x=>x.path==="/items"));
 }
});
