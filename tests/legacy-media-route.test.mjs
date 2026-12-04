import {test} from "node:test";
import assert from "node:assert/strict";
import {legacyMediaResponse} from "../src/features/security-foundation/legacy-media-route.ts";
const key="vitrina-media/94000000-0000-4000-8000-000000000001/product/94000000-0000-4000-8000-000000000010.webp";
const base="https://img.kataluu.com.br/";
test("legacy host reuses the protected public reader, strips credentials and supports HEAD",async()=>{
 const reads=[];
 const read=async request=>{reads.push(request);return new Response(new Uint8Array([1,2,3]),{headers:{"Content-Type":"image/webp","Cache-Control":"private, no-store"}})};
 const get=await legacyMediaResponse(new Request(base+key,{headers:{Authorization:"Bearer fixture",Cookie:"fixture=value"}}),read);
 assert.equal(get.status,200);assert.equal(get.headers.get("cache-control"),"private, no-store");
 assert.deepEqual([...new Uint8Array(await get.arrayBuffer())],[1,2,3]);
 assert.equal(new URL(reads[0].url).searchParams.get("key"),key);
 assert.equal(new URL(reads[0].url).pathname,"/api/media");
 assert.equal(reads[0].headers.has("authorization"),false);assert.equal(reads[0].headers.has("cookie"),false);
 const head=await legacyMediaResponse(new Request(base+key,{method:"HEAD"}),read);assert.equal(head.status,200);assert.equal(head.body,null);
});
test("legacy host denies unrelated, malformed and non-public objects; no redirect or fallback",async()=>{
 let count=0;const read=async()=>{count++;return new Response(null,{status:404});};
 for(const path of ["","/api/media?key="+key,key+"?token=fixture",key+"%2Fextra","vitrina-domain-route/secret.json","vitrina-media/invalid"]){
  const r=await legacyMediaResponse(new Request(base+path),read);assert.equal(r.status,404);
 }
 assert.equal((await legacyMediaResponse(new Request(base+key,{method:"POST"}),read)).status,404);
 assert.equal(await legacyMediaResponse(new Request("https://other.example/"+key),read),undefined);assert.equal(count,0);
 assert.equal((await legacyMediaResponse(new Request(base+key),read)).status,404);assert.equal(count,1);
 const redirect=await legacyMediaResponse(new Request(base+key),async()=>new Response(null,{status:302,headers:{Location:"https://external.example"}}));assert.equal(redirect.status,404);assert.equal(redirect.headers.has("location"),false);
});
