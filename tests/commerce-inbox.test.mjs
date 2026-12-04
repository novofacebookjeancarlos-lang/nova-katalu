import {test} from "node:test";
import assert from "node:assert/strict";
import {createHmac} from "node:crypto";
import {receiveMercadoPagoWebhook} from "../src/features/storefront-checkout/mp-inbox.server.ts";

const secret="mp-webhook-local-only-test-secret-12345678";
const requestId="b7cc4a88-4444-4abc-8abc-8899bbaa1100";
const ts="1764854444000";
const paymentId="13994776";
function signature(id=paymentId){
 const payload="id:"+id.toLowerCase()+";request-id:"+requestId+";ts:"+ts+";";
 return "ts="+ts+",v1="+createHmac("sha256",secret).update(payload).digest("hex");
}
function incoming({topic="payment",queryId=paymentId,bodyId=paymentId,signed=true,merchant="22"}={}){
 const headers={"content-type":"application/json","x-request-id":requestId};
 if(signed)headers["x-signature"]=signature(queryId);
 return new Request("https://example.test/api/storefront/mp-webhook?data.id="+queryId,{
  method:"POST",headers,body:JSON.stringify({
   type:topic,data:{id:bodyId},user_id:merchant,live_mode:false,
  })
 });
}
function database(fail=false){
 const events=[];
 return {events,rpc:async(name,values)=>{
   assert.equal(name,"storefront_mp_enqueue");
   events.push(values);
   return fail?{data:null,error:{message:"DB isolated failure"}}:{data:1,error:null};
 }};
}
test("signed notifications are persisted before HTTP 200; no provider fetch",async()=>{
 const previous=process.env.MP_WEBHOOK_SECRET;
 const oldFetch=globalThis.fetch;
 process.env.MP_WEBHOOK_SECRET=secret;
 globalThis.fetch=async()=>{throw new Error("External fetch forbidden on webhook ACK");};
 try{
  const db=database();
  const response=await receiveMercadoPagoWebhook(db,incoming());
  assert.equal(response.status,200);
  assert.equal(db.events.length,1);
  assert.equal(db.events[0].p_merchant_id,"22");
  assert.equal(db.events[0].p_environment,"sandbox");
  assert.match(db.events[0].p_delivery_hash,/^[0-9a-f]{64}$/);
 }finally{globalThis.fetch=oldFetch;if(previous===undefined)delete process.env.MP_WEBHOOK_SECRET;
 else process.env.MP_WEBHOOK_SECRET=previous;}
});
test("a DB persistence failure is NEVER acknowledged",async()=>{
 process.env.MP_WEBHOOK_SECRET=secret;
 assert.equal((await receiveMercadoPagoWebhook(database(true),incoming())).status,503);
});
test("invalid signature, malformed identifiers, and URL/body mismatch are rejected",async()=>{
 process.env.MP_WEBHOOK_SECRET=secret;
 const db=database();
 assert.equal((await receiveMercadoPagoWebhook(db,incoming({signed:false}))).status,401);
 assert.equal((await receiveMercadoPagoWebhook(db,incoming({queryId:"123",bodyId:"987"}))).status,400);
 assert.equal((await receiveMercadoPagoWebhook(db,incoming({merchant:"abc"}))).status,400);
 assert.equal(db.events.length,0);
});
test("unsigned topic hint cannot silently discard a signed payment",async()=>{
 process.env.MP_WEBHOOK_SECRET=secret;
 const db=database();
 assert.equal((await receiveMercadoPagoWebhook(db,incoming({topic:"other"}))).status,200);
 assert.equal(db.events.length,1); // durable, provider GET later determines resource
});

test("PostgreSQL bigint ID returned by PostgREST as a decimal string is acknowledged",async()=>{
 process.env.MP_WEBHOOK_SECRET=secret;
 const db={rpc:async()=>({data:"922337203685477580",error:null})};
 assert.equal((await receiveMercadoPagoWebhook(db,incoming())).status,200);
});
