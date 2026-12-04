import {test} from "node:test";
import assert from "node:assert/strict";
import {mercadoPagoFetch} from "../src/features/commerce/mercadopago-http.server.ts";
test("Worker compatibility: no unsupported redirect error, no automatic redirect or repeated POST",async()=>{
 const original=globalThis.fetch;let calls=0;
 try{
  globalThis.fetch=async(url,init)=>{
    calls++;assert.equal(url,"https://api.mercadopago.com/checkout/preferences");
    if(init.redirect==="error")throw new TypeError("Unsupported redirect mode");
    assert.equal(init.redirect,"manual");assert.equal(init.method,"POST");
    assert.equal(init.headers.get("Authorization"),"Bearer fixture");
    assert.equal(init.headers.get("X-Idempotency-Key"),"order-fixture");
    assert.equal(init.headers.get("Content-Type"),"application/json");
    return new Response(null,{status:307,headers:{Location:"https://evil.test"}});
  };
  const response=await mercadoPagoFetch("/checkout/preferences","fixture",{method:"POST",body:"{}",headers:{"X-Idempotency-Key":"order-fixture"}});
  assert.equal(response.status,307);assert.equal(calls,1);
  await assert.rejects(mercadoPagoFetch("//evil.test","fixture"),/inválido/);assert.equal(calls,1);
 }finally{globalThis.fetch=original;}
});
test("Worker compatibility: GET identity and successful preference response",async()=>{
 const original=globalThis.fetch;
 try{
 globalThis.fetch=async(url,init)=>{assert.equal(init.redirect,"manual");assert.equal(init.headers.get("Accept"),"application/json");return Response.json({id:"fixture"});};
 assert.equal((await (await mercadoPagoFetch("/users/me","fixture")).json()).id,"fixture");
 assert.equal((await (await mercadoPagoFetch("/checkout/preferences","fixture",{method:"POST",body:"{}"})).json()).id,"fixture");
 }finally{globalThis.fetch=original;}
});
