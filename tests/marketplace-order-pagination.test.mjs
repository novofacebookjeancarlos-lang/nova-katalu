import test from "node:test";
import assert from "node:assert/strict";
import {collectOrderDiscoveryPages} from "../src/features/marketplace/order-discovery.ts";
import {discoverShopeeOrders} from "../src/features/marketplace/adapters/shopee/order-discovery.server.ts";
import {discoverTikTokOrders} from "../src/features/marketplace/adapters/tiktok_shop/order-discovery.server.ts";
const order=(orderId)=>({orderId,status:"fixture"});
const page=(ids,nextCursor)=>({orders:ids.map(order),nextCursor});
const rejectsInvalid=error=>error.code==="INVALID_PROVIDER_DATA";
test("complete discovery follows cursors exactly and retains only normalized rows",async()=>{
 const seen=[];
 const result=await collectOrderDiscoveryPages(async cursor=>{
  seen.push(cursor);
  return cursor===null?page(["1"],"next"):page(["2"],null);
 });
 assert.deepEqual(seen,[null,"next"]);assert.deepEqual(result,[order("1"),order("2")]);
 assert.deepEqual(await collectOrderDiscoveryPages(async()=>page([],null)),[]);
});
test("cross-page duplicates and nonadjacent cursor cycles reject the entire batch",async()=>{
 await assert.rejects(collectOrderDiscoveryPages(async cursor=>cursor===null?page(["1"],"a"):page(["1"],null)),rejectsInvalid);
 const cycle=new Map([[null,page(["1"],"a")],["a",page(["2"],"b")],["b",page(["3"],"a")]]);
 await assert.rejects(collectOrderDiscoveryPages(async cursor=>cycle.get(cursor)),rejectsInvalid);
});
test("bounded discovery fails instead of returning a partial batch",async()=>{
 let calls=0;
 await assert.rejects(collectOrderDiscoveryPages(async()=>{calls++;return page([String(calls)],"cursor-"+calls)}),rejectsInvalid);
 assert.equal(calls,20);
 const interrupted=new Error("fixture interruption");
 await assert.rejects(collectOrderDiscoveryPages(async cursor=>{if(cursor!==null)throw interrupted;return page(["1"],"next")}),error=>error===interrupted);
 await assert.rejects(collectOrderDiscoveryPages(async()=>page(Array.from({length:51},(_,i)=>String(i+1)),null)),rejectsInvalid);
});
const now=1700000000,scope={storeId:"fixture",environment:"sandbox",accountId:"123"};
const sh={partnerId:"456",partnerKey:"fixture-key",environment:"sandbox"};
const sc={scope:{...scope,channel:"shopee"},shopId:"123",access:"fixture-access",sandboxShopVerified:true};
const tt={appKey:"fixture-app",appSecret:"fixture-secret",serviceId:"fixture-service"};
const tc={scope:{...scope,channel:"tiktok_shop"},shopId:"123",shopCipher:"fixture-cipher",access:"fixture-access",scopes:["seller.order.info"],sandboxAppVerified:true};
test("Shopee signed sandbox discovery uses two pages, no persistence or buyer data",async()=>{
 let calls=0;
 const rows=await discoverShopeeOrders(sh,sc,now-60,now,async request=>{
  const u=new URL(request.url);calls++;
  assert.equal(u.origin,"https://openplatform.sandbox.test-stable.shopee.sg");
  assert.equal(request.method,"GET");assert.equal(u.searchParams.get("cursor"),calls===1?null:"next");
  return Response.json({error:"",response:{more:calls===1,next_cursor:calls===1?"next":"",order_list:[{order_sn:"BR"+calls,order_status:"READY_TO_SHIP",buyer_username:"private-fixture"}]}});
 },()=>now);
 assert.equal(calls,2);assert.deepEqual(rows.map(x=>x.orderId),["BR1","BR2"]);assert(!JSON.stringify(rows).includes("private-fixture"));
 await assert.rejects(discoverShopeeOrders({...sh,environment:"production"},sc,now-60,now,async()=>{throw Error("must not send")},()=>now),e=>e.code==="IDENTITY_MISMATCH");
});
test("TikTok checks scope before transport and passes page token without buyer data",async()=>{
 let calls=0;
 const rows=await discoverTikTokOrders(tt,tc,now-60,now,async request=>{
  const u=new URL(request.url);calls++;
  assert.equal(request.method,"POST");assert.equal(u.searchParams.get("page_token"),calls===1?null:"next");
  assert.equal(request.headers.get("x-tts-access-token"),tc.access);
  return Response.json({code:0,data:{orders:[{id:String(calls),status:"AWAITING_SHIPMENT",update_time:now,cpf:"private-fixture"}],next_page_token:calls===1?"next":""}});
 },()=>now);
 assert.equal(calls,2);assert.deepEqual(rows.map(x=>x.orderId),["1","2"]);assert(!JSON.stringify(rows).includes("private-fixture"));
 await assert.rejects(discoverTikTokOrders(tt,{...tc,scopes:[]},now-60,now,async()=>{throw Error("must not send")},()=>now),e=>e.code==="CONNECTION_DENIED");
});
