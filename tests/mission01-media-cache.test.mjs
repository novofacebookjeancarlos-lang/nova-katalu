import {test} from "node:test";
import assert from "node:assert/strict";
import {mediaFlags,publicMediaRuntime} from "../src/features/commerce/public-media-runtime.server.ts";
import {PrivatePreviewPool} from "../src/features/security-foundation/private-preview-pool.ts";
import {legacyMediaResponse} from "../src/features/security-foundation/legacy-media-route.ts";
import {mediaResponseHeaders} from "../src/features/security-foundation/media-cache-policy.ts";
const shop="94000000-0000-4000-8000-000000000001";
const key="vitrina-media/"+shop+"/product/94000000-0000-4000-8000-000000000010.webp";
const path="/api/media?"+new URLSearchParams({key});
test("principal candidate: independent flags, unapproved cache unavailable",()=>{
 for(const indexed of [false,true])for(const cache of [false,true]){
  assert.deepEqual(mediaFlags(String(indexed),String(cache)),{
   indexed,cacheEnabled:false,invalid:cache,diagnostic:cache?(indexed?"PUBLIC_CACHE_AWAITING_AUDIT":"CACHE_REQUIRES_INDEXED"):null});
 }
 assert.equal(mediaFlags(undefined,undefined).indexed,false);
});
test("runtime selects indexed without cache; rollback of requested cache does not switch RPC",async()=>{
 const prevI=process.env.KATALU_PUBLIC_MEDIA_INDEXED_ENABLED,prevC=process.env.KATALU_PUBLIC_MEDIA_CACHE_ENABLED;
 try{
  for(const indexed of [false,true])for(const cache of [false,true]){
   process.env.KATALU_PUBLIC_MEDIA_INDEXED_ENABLED=String(indexed);
   process.env.KATALU_PUBLIC_MEDIA_CACHE_ENABLED=String(cache);
   assert.deepEqual(await publicMediaRuntime(),{indexed});
  }
 }finally{
  if(prevI===undefined)delete process.env.KATALU_PUBLIC_MEDIA_INDEXED_ENABLED;else process.env.KATALU_PUBLIC_MEDIA_INDEXED_ENABLED=prevI;
  if(prevC===undefined)delete process.env.KATALU_PUBLIC_MEDIA_CACHE_ENABLED;else process.env.KATALU_PUBLIC_MEDIA_CACHE_ENABLED=prevC;
 }
});
test("legacy GET/HEAD, refresh and conditional requests use live authorization and never forward credentials",async()=>{
 let allowed=true,calls=0;
 const seen=[];
 const read=async req=>{calls++;seen.push(req);return new Response(allowed?new Uint8Array([1,2]):null,{status:allowed?200:404,headers:mediaResponseHeaders("image/webp")});};
 const url="https://img.kataluu.com.br/"+key;
 assert.equal((await legacyMediaResponse(new Request(url),read)).status,200);
 allowed=false;
 for(const headers of [{"Cache-Control":"no-cache"},{"Cache-Control":"no-store"},{"Cache-Control":"max-age=0"},{Pragma:"no-cache"},{Range:"bytes=0-1"},{"If-None-Match":'"old"'},{"If-Modified-Since":"Wed, 01 Jan 2025 00:00:00 GMT"},{"If-Match":'"old"'},{"If-Unmodified-Since":"Wed, 01 Jan 2025 00:00:00 GMT"},{"If-Range":'"old"'}]){
  const res=await legacyMediaResponse(new Request(url,{headers:{...headers,Authorization:"Bearer private",Cookie:"session=private","X-Api-Key":"private"}}),read);
  assert.equal(res.status,404);
  for(const [name,value] of Object.entries(headers))assert.equal(seen.at(-1).headers.get(name),value);
 }
 assert.equal((await legacyMediaResponse(new Request(url,{method:"HEAD"}),read)).status,404);
 assert.equal(seen.at(-1).headers.get("cache-control"),"no-cache, no-store");
 allowed=true;
 const head=await legacyMediaResponse(new Request(url,{method:"HEAD"}),read);
 assert.equal(head.status,200);assert.equal(head.body,null);
 assert.equal(calls,13);
 for(const req of seen){assert.equal(req.method,"GET");assert.equal(req.headers.has("authorization"),false);assert.equal(req.headers.has("cookie"),false);assert.equal(req.headers.has("x-api-key"),false);}
});
test("private pool shares concurrent reads but never shares sessions or keeps completed images",async()=>{
 let reads=0;const waiting=[];
 const pool=new PrivatePreviewPool(async(path,token,signal)=>{
  reads++;return new Promise((resolve,reject)=>{
   waiting.push({resolve,signal});signal.addEventListener("abort",()=>reject(Error("aborted")),{once:true});
  });
 });
 const a=pool.acquire(path,"token-a"),b=pool.acquire(path,"token-a"),c=pool.acquire(path,"token-b");
 await Promise.resolve();await Promise.resolve();
 assert.equal(reads,2);assert.equal(a.promise,b.promise);assert.notEqual(a.promise,c.promise);
 a.release();assert.equal(waiting[0].signal.aborted,false);
 waiting[0].resolve(new Blob(["fixture"]));await b.promise;b.release();
 const fresh=pool.acquire(path,"token-a");await Promise.resolve();await Promise.resolve();
 assert.equal(reads,3);assert.notEqual(fresh.promise,b.promise);
 const aborted=assert.rejects(c.promise,/aborted/);c.release();await aborted;
 const rest=assert.rejects(fresh.promise,/aborted/);pool.dispose();await rest;
});

test("queued private reads abort immediately without waiting for active network request",async()=>{
 let reads=0,finish;
 const pool=new PrivatePreviewPool(async()=>{reads++;return new Promise(resolve=>{finish=resolve;});},1);
 const active=pool.acquire(path+"#active","token-a");
 await Promise.resolve();await Promise.resolve();
 const queued=pool.acquire(path+"#queued","token-a");
 const denied=assert.rejects(queued.promise,/aborted/);
 queued.release();
 await denied; // Must settle while the first fetch is still pending.
 assert.equal(reads,1);
 const next=pool.acquire(path+"#next","token-b");
 const cancelled=assert.rejects(next.promise,/aborted/);
 pool.dispose();await cancelled;
 finish(new Blob(["fixture"]));await active.promise;active.release();
 assert.equal(reads,1);
});
