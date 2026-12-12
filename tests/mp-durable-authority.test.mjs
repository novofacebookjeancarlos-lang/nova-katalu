import {test} from "node:test";
import assert from "node:assert/strict";
import {createHmac} from "node:crypto";
import {receiveWithInstalledInbox} from "../src/features/storefront-checkout/mp-webhook-authority.ts";
import {receiveMercadoPagoWebhook} from "../src/features/storefront-checkout/mp-inbox.server.ts";
const receiveMerchantPaymentEvent=(db,request)=>receiveWithInstalledInbox(db,()=>receiveMercadoPagoWebhook(db,request));

const secret="test-mercadopago-webhook-reconciliation-key";
const paymentId="13994776",requestId="0b010a8c-d17e-4891-9877-885533221100",ts="1764854444000";
function notification(){
 const payload=`id:${paymentId};request-id:${requestId};ts:${ts};`;
 const hmac=createHmac("sha256",secret).update(payload).digest("hex");
 return new Request("https://app.example.test/api/storefront/mp-webhook?data.id="+paymentId,{
  method:"POST",headers:{"Content-Type":"application/json","x-request-id":requestId,
   "x-signature":`ts=${ts},v1=${hmac}`},
  body:JSON.stringify({type:"payment",data:{id:paymentId},user_id:"123",live_mode:false}),
 });
}
function database({marker="felipe-mp-durable-v3",fail=false}={}){
 const calls=[];
 return {calls,rpc:async(name,args)=>{
   calls.push({name,args});
   if(name==="storefront_mp_schema_marker")return {data:marker,error:null};
   assert.equal(name,"storefront_mp_enqueue");
   return fail?{data:null,error:{code:"TEST_WRITE_FAILURE"}}:{data:"33",error:null};
 }};
}
test("old payment events remain receivable while new checkout and durable drain are disabled",async()=>{
 const before={...process.env};const fetchBefore=globalThis.fetch;
 process.env.MP_WEBHOOK_SECRET=secret;process.env.STOREFRONT_CHECKOUT_ENABLED="false";
 process.env.MP_DURABLE_DRAIN_ENABLED="false";process.env.MP_DURABLE_EVENTS_ENABLED="false";
 globalThis.fetch=async()=>{throw Error("provider network forbidden on webhook ACK")};
 try{
   const db=database();
   const response=await receiveMerchantPaymentEvent(db,notification());
   assert.equal(response.status,200);
   assert.deepEqual(db.calls.map(x=>x.name),["storefront_mp_schema_marker","storefront_mp_enqueue"]);
   assert.equal(db.calls[1].args.p_payment_id,paymentId);
   assert.equal(db.calls[1].args.p_merchant_id,"123");
   assert.equal(db.calls[1].args.p_environment,"sandbox");
 }finally{globalThis.fetch=fetchBefore;Object.keys(process.env).filter(k=>!(k in before)).forEach(k=>delete process.env[k]);Object.assign(process.env,before);}
});
test("no schema marker or failing durable insert returns retry without settlement or legacy fallback",async()=>{
 const before=process.env.MP_WEBHOOK_SECRET;process.env.MP_WEBHOOK_SECRET=secret;
 try{
   const missing=database({marker:"other"});
   assert.equal((await receiveMerchantPaymentEvent(missing,notification())).status,503);
   assert.deepEqual(missing.calls.map(x=>x.name),["storefront_mp_schema_marker"]);
   const failed=database({fail:true});
   assert.equal((await receiveMerchantPaymentEvent(failed,notification())).status,503);
   assert.deepEqual(failed.calls.map(x=>x.name),["storefront_mp_schema_marker","storefront_mp_enqueue"]);
 }finally{if(before===undefined)delete process.env.MP_WEBHOOK_SECRET;else process.env.MP_WEBHOOK_SECRET=before;}
});
