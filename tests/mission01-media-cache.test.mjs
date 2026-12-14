import {test} from "node:test";
import assert from "node:assert/strict";
import {serveCachedPublicMedia,publicMediaCacheKey,publicMediaTtlMs} from "../src/features/commerce/public-media-cache.server.ts";
import {parseMediaReference} from "../src/features/security-foundation/media-read-policy.ts";
import {PrivatePreviewPool} from "../src/features/security-foundation/private-preview-pool.ts";
const shop="94000000-0000-4000-8000-000000000001";
const key="vitrina-media/"+shop+"/product/94000000-0000-4000-8000-000000000010.webp";
const ref=parseMediaReference(key);
const path="/api/media?"+new URLSearchParams({key});
const url="https://app.kataluu.com.br"+path;
const request=(headers={},host="https://app.kataluu.com.br")=>new Request(host+path,{headers});
const image=(extra={})=>new Response(new Uint8Array([1,2,3,4]),{headers:{"Content-Type":"image/webp","Content-Length":"4","Cache-Control":"private, no-store",...extra}});
const error=status=>Response.json({message:"denied"},{status,headers:{"Cache-Control":"private, no-store"}});
function fixture(){
 let clock=1_000_000,calls=0,r2=0,allowed=true,puts=0,failCache=false;
 const entries=new Map(),pending=[];
 const cache={
  async match(req){
   if(failCache)throw Error("cache unavailable");
   const entry=entries.get(req.url);
   return entry?new Response(entry.bytes.slice(0),{headers:entry.headers}):undefined;
  },
  async put(req,res){
   puts++;
   entries.set(req.url,{bytes:await res.arrayBuffer(),headers:new Headers(res.headers)});
  },
 };
 const deps={cache,waitUntil:p=>pending.push(p),now:()=>clock};
 const read=async()=>{calls++;if(!allowed)return error(404);r2++;return image();};
 const get=async(req=request(),origin=read)=>{
  const response=await serveCachedPublicMedia(req,ref,origin,deps);
  await response.arrayBuffer();
  await Promise.all(pending.splice(0));
  return response;
 };
 return {deps,get,read,entries,stats:()=>({calls,r2,puts}),advance:n=>clock+=n,deny:()=>allowed=false,failCache:()=>failCache=true};
}
test("100 repeated anonymous reads: 1 authorization and R2 read, 99 edge hits",async t=>{
 const f=fixture();
 for(let i=0;i<100;i++){
  const r=await f.get();
  assert.equal(r.status,200);
  assert.equal(r.headers.get("x-katalu-public-media-cache"),i===0?"MISS":"HIT");
  assert.equal(r.headers.get("cloudflare-cdn-cache-control"),"no-store");
 }
 assert.deepEqual(f.stats(),{calls:1,r2:1,puts:1});
 t.diagnostic("synthetic: baseline 100 backend reads; cache 1 backend read; hit ratio 99%; reduction 99%");
});
test("deadline does not renew on hits; revoked URL denied after expiry in each region",async()=>{
 const f=fixture(),other=fixture();
 await f.get();await other.get();
 f.deny();other.deny();
 f.advance(publicMediaTtlMs-1000);
 const hit=await f.get();
 assert.equal(hit.headers.get("cache-control"),"private, max-age=1, must-revalidate");
 assert.equal(hit.headers.has("x-katalu-media-deadline"),false);
 f.advance(1001);
 assert.equal((await f.get()).status,404);
 other.advance(publicMediaTtlMs+1);
 assert.equal((await other.get()).status,404);
 assert.equal(f.stats().r2,1);
});
test("authorization and cookies bypass edge and never store authenticated responses",async()=>{
 const f=fixture();
 await f.get();
 for(const headers of [{Authorization:"Bearer synthetic-private"},{Authorization:"malformed"},{Cookie:"session=private"}]){
  const r=await f.get(request(headers));
  assert.equal(r.headers.get("cache-control"),"private, no-store");
  assert.equal(r.headers.has("x-katalu-public-media-cache"),false);
 }
 assert.equal(f.stats().calls,4);assert.equal(f.stats().puts,1);
});
test("keys include tenant, host and version; aliases cannot poison the key",()=>{
 const a=publicMediaCacheKey(request(),ref);
 const b=publicMediaCacheKey(request({},"https://loja.kataluu.com.br"),ref);
 assert.notEqual(a.url,b.url);
 const wrong=key.replace(shop,"94000000-0000-4000-8000-000000000002");
 assert.equal(publicMediaCacheKey(new Request("https://app.kataluu.com.br/api/media?"+new URLSearchParams({key:wrong})),ref),null);
 assert.equal(publicMediaCacheKey(new Request(url+"&key="+encodeURIComponent(key)),ref),null);
 assert.equal(publicMediaCacheKey(new Request(url+"&irrelevant=1"),ref).url,a.url);
 assert.equal(publicMediaCacheKey(request({Range:"bytes=0-1"}),ref),null);
 assert.equal(publicMediaCacheKey(request({"Cache-Control":"no-cache"}),ref),null);
 assert.equal(publicMediaCacheKey(new Request(url,{method:"HEAD"}),ref),null);
});
test("negative authorization, R2 failures, missing size, cookie responses and partial content never enter cache",async()=>{
 const f=fixture();
 for(const status of [404,503,502])assert.equal((await f.get(request(),async()=>error(status))).status,status);
 await f.get(request(),async()=>new Response(new Uint8Array([1]),{headers:{"Content-Type":"image/webp"}}));
 await f.get(request(),async()=>image({"Set-Cookie":"private=yes"}));
 await f.get(request(),async()=>new Response(new Uint8Array([1]),{status:206,headers:{"Content-Type":"image/webp","Content-Length":"1","Content-Range":"bytes 0-0/4"}}));
 assert.equal(f.stats().puts,0);
});
test("expired during origin read fails closed; cache infrastructure outage falls back to live authorization",async()=>{
 const f=fixture();
 const late=await f.get(request(),async()=>{f.advance(publicMediaTtlMs+1);return image();});
 assert.equal(late.status,503);assert.equal(f.stats().puts,0);
 f.failCache();f.deny();
 assert.equal((await f.get()).status,404);
});
test("concurrent warm hits do not authorize or read R2 again",async()=>{
 const f=fixture();await f.get();
 await Promise.all(Array.from({length:50},()=>f.get()));
 assert.deepEqual(f.stats(),{calls:1,r2:1,puts:1});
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

test("all four independent flag combinations",async()=>{
 const {mediaFlags}=await import("../src/features/commerce/public-media-runtime.server.ts");
 for(const indexed of [false,true])for(const cache of [false,true]){
  assert.deepEqual(mediaFlags(String(indexed),String(cache)),{indexed,cacheEnabled:indexed&&cache,invalid:cache&&!indexed});
 }
});
test("legacy warm cache: explicit revalidation, HEAD and conditionals never reuse revoked authorization",async()=>{
 const {legacyMediaResponse}=await import("../src/features/security-foundation/legacy-media-route.ts");
 const f=fixture(),legacy="https://img.kataluu.com.br/"+key,pending=[];
 const read=async req=>{
  assert.equal(req.headers.has("authorization"),false);
  assert.equal(req.headers.has("cookie"),false);
  assert.equal(req.headers.has("x-api-key"),false);
  return serveCachedPublicMedia(req,ref,f.read,{...f.deps,waitUntil:p=>pending.push(p)});
 };
 const warm=await legacyMediaResponse(new Request(legacy),read);
 assert.equal(warm.status,200);await warm.arrayBuffer();await Promise.all(pending.splice(0));
 f.deny();
 for(const headers of [{"Cache-Control":"no-cache"},{"Cache-Control":"no-store"},{"Cache-Control":"max-age=0"},{Pragma:"no-cache"},{Range:"bytes=0-1"},{"If-None-Match":'"old"'},{"If-Modified-Since":"Wed, 01 Jan 2025 00:00:00 GMT"},{"If-Match":'"old"'},{"If-Unmodified-Since":"Wed, 01 Jan 2025 00:00:00 GMT"},{"If-Range":'"old"'}]){
  const res=await legacyMediaResponse(new Request(legacy,{headers:{...headers,Authorization:"Bearer private",Cookie:"private=1","X-Api-Key":"private"}}),read);
  assert.equal(res.status,404);
 }
 assert.equal((await legacyMediaResponse(new Request(legacy,{method:"HEAD"}),read)).status,404);
 assert.equal(f.stats().puts,1);
});
test("revocation during origin read and delayed cache write cannot renew the original deadline",async()=>{
 const f=fixture();const pending=[];
 const deps={...f.deps,waitUntil:p=>pending.push(p)};
 const first=await serveCachedPublicMedia(request(),ref,async()=>{
  f.advance(10_000);f.deny();return image();
 },deps);
 await first.arrayBuffer();f.advance(publicMediaTtlMs+1);await Promise.all(pending);
 assert.equal((await f.get()).status,404);
});
test("rollback ignores existing cache and returns current authorization",async()=>{
 const f=fixture();await f.get();f.deny();
 const {mediaFlags}=await import("../src/features/commerce/public-media-runtime.server.ts");
 const flags=mediaFlags("true","false");
 assert.equal(flags.indexed,true);assert.equal(flags.cacheEnabled,false);
 let live=0;
 const read=async()=>{live++;return error(404);};
 const response=flags.cacheEnabled?await serveCachedPublicMedia(request(),ref,read,f.deps):await read();
 assert.equal(response.status,404);assert.equal(live,1);
 assert.equal(f.entries.size,1);
});

test("experimental residual-window policy: revocation of formerly public media, never private media",async t=>{
 for(const scenario of ["administrative suspension","commercial expiry","access cancellation","hide","archive","delete","plan reduction","photo cap reduction","image replacement","unpublish","concurrent update"]){
  const f=fixture();await f.get();f.deny();
  f.advance(1);
  const residual=await f.get();
  // This is the explicit unresolved policy risk, not evidence of approval.
  assert.equal(residual.status,200,scenario);
  f.advance(publicMediaTtlMs);
  assert.equal((await f.get()).status,404,scenario);
  assert.equal(f.stats().puts,1);
 }
 const never=fixture();never.deny();
 assert.equal((await never.get()).status,404);assert.equal(never.stats().puts,0);
 t.diagnostic("formerly public remains accessible within experimental residual window; never-authorized content is not admitted");
});
test("clock rollback outside original window fails closed; R2/DB failures after expiry stay errors",async()=>{
 const f=fixture();await f.get();f.deny();
 f.advance(-publicMediaTtlMs);
 assert.equal((await f.get()).status,404);
 f.advance(2*publicMediaTtlMs+1);
 assert.equal((await f.get(request(),async()=>error(503))).status,503);
 assert.equal((await f.get(request(),async()=>error(502))).status,502);
 assert.equal(f.stats().puts,1);
});
test("cold concurrency is bounded per response, not cross-request promise state",async()=>{
 const f=fixture();await Promise.all(Array.from({length:8},()=>f.get()));
 assert.ok(f.stats().calls>=1&&f.stats().calls<=8);
 assert.equal((await f.get()).headers.get("x-katalu-public-media-cache"),"HIT");
});
