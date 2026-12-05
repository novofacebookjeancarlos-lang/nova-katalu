import {test} from "node:test";
import assert from "node:assert/strict";
import {basketKey,readBasket,writeBasket,sanitizeBasket} from "../src/features/storefront/shared/basket-storage.ts";
import {productionWorkerConfig} from "../scripts/fundacao/configure-production-worker.mjs";
const products=[{id:"p",variants:[{id:"a",stock:3},{id:"b",stock:0},{id:"c",stock:2000}]}];
const requestKey="11111111-1111-4111-8111-111111111111";
test("basket persists on reload, retains idempotency and isolates stores",()=>{
 const data=new Map();
 const storage={getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value),removeItem:key=>data.delete(key)};
 const key=basketKey({id:"one",slug:"shop"});
 writeBasket(storage,key,{cart:{a:2},requestKey});
 assert.deepEqual(readBasket(storage,key,products),{cart:{a:2},requestKey});
 assert.deepEqual(readBasket(storage,basketKey({id:"two",slug:"shop"}),products),{cart:{}});
 writeBasket(storage,key,{cart:{}});
 assert.deepEqual(readBasket(storage,key,products),{cart:{}});
 storage.setItem(key,"bad json");assert.deepEqual(readBasket(storage,key,products),{cart:{}});
});
test("basket never restores unavailable, foreign, fractional or excessive items",()=>{
 assert.deepEqual(sanitizeBasket({cart:{a:7,b:1,c:9999,d:4},requestKey},products),{cart:{a:3,c:999},requestKey:undefined});
 assert.deepEqual(sanitizeBasket({cart:{a:1.2},requestKey},products),{cart:{},requestKey:undefined});
});
test("release preserves financial schedule and configures five-minute GC and sanitized logging",()=>{
 const before={name:"nova-katalu",triggers:{crons:["*/15 * * * *"]},compatibility_flags:["nodejs_compat"],vars:{A:"B"}};
 const result=productionWorkerConfig(before);
 assert.deepEqual(result.triggers.crons,["*/15 * * * *","*/5 * * * *"]);
 assert.deepEqual(result.compatibility_flags,before.compatibility_flags);
 assert.deepEqual(result.vars,before.vars);
 assert.equal(result.observability.enabled,true);
 assert.equal(result.observability.logs.enabled,true);
 assert.equal(result.observability.logs.invocation_logs,false);
 assert.deepEqual(productionWorkerConfig(result),result);
});
