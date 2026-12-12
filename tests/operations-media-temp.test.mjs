import {test} from "node:test";
import assert from "node:assert/strict";
import {importTempKey,parseImportTempKey} from "../src/features/commerce/media-temp-keys.ts";
import {mediaTemporaryStore} from "../src/lib/r2.server.ts";
import {readFile} from "node:fs/promises";
const shop="12345678-1234-4123-8123-123456789000",
 op="12345678-1234-4123-8123-123456789001",
 photo="12345678-1234-4123-8123-123456789002";
test("private R2 temporary keys remain tenant and operation bound",()=>{
 const key=importTempKey(shop,op,photo,"webp");
 const parsed=parseImportTempKey(key);
 assert.equal(parsed.shop,shop);
 assert.equal(parsed.operation,op);
 assert.equal(parsed.finalKey,`vitrina-media/${shop}/product/${photo}.webp`);
 for(const unsafe of [
   "vitrina-media/"+shop+"/product/"+photo+".webp",
   "vitrina-import/"+shop+"/"+op+"/../"+photo+".webp",
   "vitrina-import/"+shop+"/"+op+"/"+photo+".svg",
   "vitrina-import/another-store/"+op+"/"+photo+".webp",
 ])assert.equal(parseImportTempKey(unsafe),null);
 assert.throws(()=>importTempKey(shop,op,"../../x","webp"));
});
test("missing/equal temporary bucket fails closed and never uses definitive bucket",()=>{
 const values=["R2_ACCOUNT_ID","R2_BUCKET_NAME","R2_TEMP_BUCKET_NAME","R2_ACCESS_KEY_ID","R2_SECRET_ACCESS_KEY"];
 const original=Object.fromEntries(values.map(x=>[x,process.env[x]]));
 try{
   Object.assign(process.env,{R2_ACCOUNT_ID:"unit-test",R2_BUCKET_NAME:"final",R2_ACCESS_KEY_ID:"id",R2_SECRET_ACCESS_KEY:"secret"});
   delete process.env.R2_TEMP_BUCKET_NAME;
   assert.equal(mediaTemporaryStore(),undefined);
   process.env.R2_TEMP_BUCKET_NAME="final";
   assert.equal(mediaTemporaryStore(),undefined);
   process.env.R2_TEMP_BUCKET_NAME="private-temp";
   assert.equal(typeof mediaTemporaryStore(),"function");
 }finally{for(const value of values){
   if(original[value]===undefined)delete process.env[value];
   else process.env[value]=original[value];
 }}
});
test("cleanup only targets temporary bucket and never deletes final catalog keys",async()=>{
 const source=await readFile("src/features/commerce/media-temporary.server.ts","utf8");
 const sql=await readFile("docs/reconstrucao/felipe/operational-media-temporary.proposed.sql","utf8");
 assert.match(source,/await mediaTemporaryStoreAsync\(\)/);
 assert.match(source,/tmp\(row.key,\{method:"DELETE"/);
 assert.doesNotMatch(source,/definitive\([^\n]*method:"DELETE"/);
 assert.match(sql,/FOR UPDATE OF t SKIP LOCKED/);
 assert.match(sql,/SELECT 1 FROM public\.products/);
 assert.match(sql,/expires_at timestamptz NOT NULL DEFAULT clock_timestamp\(\)\+interval '1 hour'/);
});

test("native R2 private adapter keeps import keys isolated from published media",async()=>{
 const {nativeImportTempStore}=await import("../src/lib/private-r2-import.server.ts");
 const key=importTempKey(shop,op,photo,"webp"),objects=new Map();
 const bucket={
  async get(k){const o=objects.get(k);return o?{body:new Response(o.bytes).body,httpMetadata:{contentType:o.type}}:null;},
  async put(k,b,options){if(objects.has(k))return null;objects.set(k,{bytes:b,type:options.httpMetadata.contentType});return {key:k};},
  async delete(k){objects.delete(k);}
 };
 const stage=nativeImportTempStore(bucket),bytes=new Uint8Array([82,73,70,70,1,2,3,4,87,69,66,80]);
 assert.equal((await stage(key,{method:"PUT",headers:{"Content-Type":"image/webp"},body:bytes.buffer})).status,201);
 assert.equal((await stage(key,{method:"PUT",headers:{"Content-Type":"image/webp"},body:bytes.buffer})).status,412);
 const received=await stage(key);
 assert.equal(received.status,200);
 assert.equal(received.headers.get("content-type"),"image/webp");
 assert.deepEqual(new Uint8Array(await received.arrayBuffer()),bytes);
 assert.equal((await stage("vitrina-media/"+shop+"/product/"+photo+".webp",{method:"DELETE"})).status,400);
 assert.equal((await stage(key,{method:"DELETE"})).status,204);
 assert.equal((await stage(key)).status,404);
});

test("shared R2 staging fallback never reads, overwrites or deletes any permanent media",async()=>{
 const {namespaceScopedTempStore}=await import("../src/lib/private-r2-import.server.ts");
 const key=importTempKey(shop,op,photo,"webp"),calls=[];
 const secure=namespaceScopedTempStore(async(k,init)=>{
  calls.push({key:k,method:init?.method??"GET"});
  return new Response(null,{status:204});
 });
 assert.equal((await secure(key,{method:"PUT"})).status,204);
 assert.equal((await secure(key,{method:"DELETE"})).status,204);
 for(const forbidden of [
  `vitrina-media/${shop}/product/${photo}.webp`,
  `vitrina-import/${shop}/${op}/../${photo}.webp`,
  `vitrina-import/${shop}/${op}/${photo}.svg`,
  `vitrina-import/${shop}/${op}/${photo}.webp/other`,
 ]){
  assert.equal((await secure(forbidden,{method:"DELETE"})).status,404);
  assert.equal((await secure(forbidden)).status,404);
 }
 assert.equal(calls.length,2);
 assert.deepEqual(calls.map(x=>x.key),[key,key]);
});

test("R2 stores resolve explicit Worker bindings without relying on process.env",async()=>{
 const {mediaStore}=await import("../src/lib/r2.server.ts");
 const configured={
  R2_ACCOUNT_ID:"example-account",
  R2_BUCKET_NAME:"permanent-media",
  R2_TEMP_BUCKET_NAME:"temporary-media",
  R2_ACCESS_KEY_ID:"access-for-test",
  R2_SECRET_ACCESS_KEY:"secret-for-test",
 };
 assert.equal(typeof mediaStore(configured),"function");
 assert.equal(typeof mediaTemporaryStore(configured),"function");
 assert.equal(mediaTemporaryStore({...configured,R2_TEMP_BUCKET_NAME:"permanent-media"}),undefined);
 assert.equal(mediaStore({...configured,R2_ACCESS_KEY_ID:undefined}),undefined);
});
