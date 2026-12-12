import test from "node:test";
import assert from "node:assert/strict";
import {createMercadoLivreTestListing} from "../src/features/marketplace/adapters/mercado_livre/publication.server.ts";
import {runMarketplaceBatch} from "../src/features/marketplace/engine.server.ts";
const shop="00000000-0000-4000-8000-000000000001",scope={storeId:shop,channel:"mercado_livre",environment:"sandbox",accountId:"123"};
const key="vitrina-media/"+shop+"/product/00000000-0000-4000-8000-000000000002.jpg";
const payload={variantId:"fixture-variant",productId:"fixture-product",name:"TESTE - NÃO COMPRAR Camiseta",label:"Padrão",description:"fixture",priceCents:1999,photos:["https://app.kataluu.com.br/api/media?key="+encodeURIComponent(key)],variantPhoto:null,sku:"TEST",barcode:null,attributes:{},requestKey:"fixture-request",initialStock:0};
const config={categoryId:"MLB123",listingTypeId:"gold_special",condition:"new",attributes:[{id:"BRAND",value_name:"Fixture"}]};
const remote={id:"MLB987",seller_id:123,site_id:"MLB",currency_id:"BRL",category_id:"MLB123",price:19.99,available_quantity:0,status:"paused",sub_status:["out_of_stock"],tags:["test_item"],variations:[],user_product_id:null,catalog_listing:false};
function fixture({approved=true,up=false,live=false,unknown=false,remotePatch={},newRequired=false,validateStatus=204}={}){
 const calls=[];
 const deps={zeroStockPublicationApproved:async(s,v,c)=>approved&&s.storeId===shop&&v===payload.variantId&&c===config.categoryId,
  publicMediaAllowed:async(s,k)=>s===shop&&k===key,send:async req=>{
   const path=new URL(req.url).pathname;calls.push({path,method:req.method});
   if(path==="/users/me")return Response.json({id:123,site_id:"MLB",tags:live?[]:up?["test_user","user_product_seller"]:["test_user"]});
   if(path==="/categories/MLB123")return Response.json({id:"MLB123",children_categories:[],settings:{listing_allowed:true,status:"enabled",adult_content:false,currencies:["BRL"],buying_modes:["buy_it_now"],item_conditions:["new"],max_title_length:60,max_pictures_per_item:12,minimum_price:1,maximum_price:null}});
   if(path.endsWith("/attributes"))return Response.json([{id:"BRAND",tags:{required:true}},...(newRequired?[{id:"MODEL",tags:{new_required:true}}]:[])]);
   if(path==="/items/validate")return new Response(null,{status:validateStatus});
   if(path==="/items"&&req.method==="POST"){
    const body=await req.json();assert.equal(body.available_quantity,0);assert.equal(body.price,19.99);
    if(unknown)throw Error("fixture lost response");
    return Response.json({id:remote.id},{status:201});
   }
   assert.equal(path,"/items/MLB987");return Response.json({...remote,...remotePatch});
  }};
 const adapter={channel:"mercado_livre",verifyWebhook:async()=>null,fetchOrder:async()=>{throw Error("not used");},execute:async()=>{throw Error("not used");},
 publish:(access,s,body)=>createMercadoLivreTestListing(access,s,body,config,deps)};
 let claimed=false,finished;
 const ports={resolveAccount:async()=>scope,allowed:async()=>true,getAccess:async()=>"fixture-access",claim:async()=>{if(claimed)return null;claimed=true;return {id:"fixture",scope,kind:"publish",jobKey:payload.requestKey,resourceKey:payload.variantId,attempts:1,leaseId:"fixture-lease"};},
 publicationPayload:async()=>payload,finish:async(_job,result)=>{finished=result;return true;}};
 return {deps,calls,adapter,ports,finished:()=>finished};
}
test("publish job confirms exact paused test listing at zero stock before ACK",async()=>{
 const f=fixture();assert.equal((await runMarketplaceBatch(f.adapter,f.ports,"sandbox")).completed,1);
 assert.equal(f.finished().publicationAck.externalListingId,remote.id);assert.equal(f.finished().publicationAck.confirmedStock,0);
 assert.deepEqual(f.calls.slice(-3).map(x=>x.path),["/items/validate","/items","/items/MLB987"]);
});
test("unproven capability, live seller, UP, missing new-required attribute and validator refusal do not create",async()=>{
 for(const opts of [{approved:false},{up:true},{live:true},{newRequired:true},{validateStatus:400}]){
  const f=fixture(opts);await assert.rejects(createMercadoLivreTestListing("fixture-access",scope,payload,config,f.deps));
  assert(!f.calls.some(x=>x.path==="/items"));
 }
});
test("unknown delivery or mismatched remote identity/stock quarantines rather than retrying",async()=>{
 for(const opts of [{unknown:true},{remotePatch:{seller_id:456}},{remotePatch:{available_quantity:1}},{remotePatch:{tags:[]}},{remotePatch:{price:20}}]){
  const f=fixture(opts);assert.equal((await runMarketplaceBatch(f.adapter,f.ports,"sandbox")).deferred,1);
  assert.equal(f.finished().state,"quarantined");assert.equal(f.finished().code,"AMBIGUOUS_WRITE");
  assert.equal(f.calls.filter(x=>x.path==="/items").length,1);
 }
});
