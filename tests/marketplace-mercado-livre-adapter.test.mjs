import test from "node:test";
import assert from "node:assert/strict";
import {createMercadoLivreSandboxAdapter,mercadoLivreSandboxOrder,refreshMercadoLivreSandbox} from "../src/features/marketplace/adapters/mercado_livre/sandbox-adapter.server.ts";
const scope={storeId:"fixture-shop",channel:"mercado_livre",environment:"sandbox",accountId:"123"};
const seller={id:"123",site_id:"MLB",tags:["test_user","warehouse_management"]};
const stock={id:"MLBU123",user_id:"123",locations:[{type:"seller_warehouse",store_id:"456",network_node_id:"BRP789",quantity:2}]};
const projection={listingId:"fixture-listing",version:1,quantity:3,externalListingId:"MLB123",externalVariantId:"",externalProductId:"MLBU123"};
const binding={userProductId:"MLBU123",storeId:"456",nodeId:"BRP789"};
const order={id:"55",seller:{id:"123"},status:"paid",currency_id:"BRL",date_last_updated:"2026-12-07T12:00:00Z",total_amount:19.98,
 tags:["test_order","paid"],order_items:[{item:{id:"MLB123",variation_id:null},currency_id:"BRL",quantity:2,unit_price:9.99}],
 payments:[{status:"approved",currency_id:"BRL",transaction_amount:19.98}]};
test("ML sandbox order semantics, no automatic return and no live sale",()=>{
 const snapshot=mercadoLivreSandboxOrder(order,scope,"55");
 assert.equal(snapshot.state,"sold");assert.equal(snapshot.totalCents,1998);assert.equal(snapshot.lines[0].externalVariantId,"");
 assert.equal(mercadoLivreSandboxOrder({...order,status:"cancelled"},scope,"55").state,"canceled");
 assert.equal(mercadoLivreSandboxOrder({...order,status:"payment_required"},scope,"55").state,"reserved");
 assert.throws(()=>mercadoLivreSandboxOrder({...order,status:"partially_refunded"},scope,"55"),{code:"STOCK_REVIEW"});
 assert.throws(()=>mercadoLivreSandboxOrder({...order,payments:[{status:"approved",currency_id:"BRL",transaction_amount:1}]},scope,"55"),{code:"STOCK_REVIEW"});
 assert.throws(()=>mercadoLivreSandboxOrder({...order,tags:["paid"]},scope,"55"),{code:"CONNECTION_DENIED"});
 assert.throws(()=>mercadoLivreSandboxOrder(order,{...scope,environment:"production"},"55"),{code:"CONNECTION_DENIED"});
});
test("ML adapter checks remote test identity before reading the order",async()=>{
 const calls=[];
 const adapter=createMercadoLivreSandboxAdapter({warehouse:async()=>null,send:async req=>{
  calls.push(new URL(req.url).pathname);return Response.json(calls.length===1?seller:order);
 }});
 assert.equal((await adapter.fetchOrder("fixture-access",scope,"55")).state,"sold");
 assert.deepEqual(calls,["/users/me","/orders/55"]);
 assert.equal(await adapter.verifyWebhook(new Request("https://example.invalid")),null);
 let liveCalls=0;
 const live=createMercadoLivreSandboxAdapter({warehouse:async()=>binding,send:async()=>{liveCalls++;return Response.json({...seller,tags:[]});}});
 await assert.rejects(live.setStock("fixture-access",scope,projection),{code:"CONNECTION_DENIED"});assert.equal(liveCalls,1);
});
function inventoryFixture({mismatch=false,multiple=false,lost=false}={}){
 const calls=[];let written=false;
 const adapter=createMercadoLivreSandboxAdapter({warehouse:async()=>binding,send:async req=>{
  const path=new URL(req.url).pathname;calls.push([req.method,path]);
  if(path==="/users/me")return Response.json(seller);
  if(path==="/items/MLB123")return Response.json({id:"MLB123",seller_id:123,user_product_id:"MLBU123",variations:[]});
  if(req.method==="PUT"){
   assert.equal(req.headers.get("x-version"),"9007199254740993");assert.equal(req.redirect,"error");
   assert.deepEqual(await req.json(),{locations:[{store_id:"456",network_node_id:"BRP789",quantity:3}]});
   written=true;if(lost)throw Error("synthetic lost response");return new Response(null,{status:204});
  }
  const location={...stock.locations[0],quantity:written&&!mismatch?3:2};
  return Response.json({...stock,locations:multiple?[location,{...location,store_id:"999"}]:[location]},{headers:{"x-version":"9007199254740993"}});
 }});
 return {adapter,calls};
}
test("ML versioned stock PUT and authenticated readback, never blind retry",async()=>{
 const {adapter,calls}=inventoryFixture();
 await adapter.setStock("fixture-access",scope,projection);
 assert.deepEqual(calls.map(x=>x[0]),["GET","GET","GET","PUT","GET"]);
 for(const options of [{mismatch:true},{lost:true}]){
   const fixture=inventoryFixture(options);
   await assert.rejects(fixture.adapter.setStock("fixture-access",scope,projection),{code:"AMBIGUOUS_WRITE"});
   assert.equal(fixture.calls.filter(x=>x[0]==="PUT").length,1);
 }
 const multi=inventoryFixture({multiple:true});
 await assert.rejects(multi.adapter.setStock("fixture-access",scope,projection),{code:"UNSUPPORTED_OPERATION"});
 assert.equal(multi.calls.filter(x=>x[0]==="PUT").length,0);
});
test("ML refresh pair must belong to remotely verified test seller",async()=>{
 const app={clientId:"123",clientSecret:"fixture-secret",pkce:true};let calls=0;
 const send=async req=>{calls++;return Response.json(calls===1?{access_token:"new-fixture-access",refresh_token:"new-fixture-refresh",expires_in:3600,user_id:123}:seller);};
 const pair=await refreshMercadoLivreSandbox(app,send,scope,"fixture-refresh");assert.equal(pair.refresh_token,"new-fixture-refresh");assert.equal(calls,2);
});
