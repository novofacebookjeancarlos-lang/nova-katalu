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
 assert.match(source,/const tmp=mediaTemporaryStore\(\)/);
 assert.match(source,/tmp\(row.key,\{method:"DELETE"/);
 assert.doesNotMatch(source,/definitive\([^\n]*method:"DELETE"/);
 assert.match(sql,/FOR UPDATE OF t SKIP LOCKED/);
 assert.match(sql,/SELECT 1 FROM public\.products/);
 assert.match(sql,/expires_at timestamptz NOT NULL DEFAULT clock_timestamp\(\)\+interval '1 hour'/);
});
