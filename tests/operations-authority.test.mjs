import {readFile} from "node:fs/promises";
import {test} from "node:test";
import assert from "node:assert/strict";
import {readOperationalDecision} from "../src/features/commerce/operational-authority.ts";
import {parseCommercialDecision,commercialMessages} from "../src/features/commerce/operation-contract.ts";
import {commercialErrorResponse} from "../src/features/commerce/operational-authority.server.ts";

const store="12345678-1234-4123-8123-123456789000";
const op="catalog.product.write";
const limits={maxProducts:100,maxPhotosPerProduct:10};
function response(allowed,revision="r1",code=allowed?null:"COMMERCIAL_DENIED"){
 return {version:1,storeId:store,operation:op,allowed,code,revision,limits:allowed?limits:null};
}
test("contract requires store and operation binding, version and complete limits",()=>{
 assert.equal(parseCommercialDecision(response(true),store,op).allowed,true);
 for(const bad of [{...response(true),storeId:"other"},{...response(true),operation:"storefront.checkout"},
   {...response(true),version:2},{...response(true),limits:{...limits,maxProducts:-1}},
   {...response(true),code:"COMMERCIAL_UNKNOWN"},response(true,""),null]){
   assert.equal(parseCommercialDecision(bad,store,op).allowed,false);
   assert.equal(parseCommercialDecision(bad,store,op).code,"COMMERCIAL_NOT_READY");
 }
});
test("each operation reads current contract revision; paid upgrade needs no logout or cached JWT",async()=>{
 let calls=0;let next=response(false,"r1");
 const db={rpc:async(name,args)=>{
  calls++;assert.equal(name,"commercial_operational_access");
  assert.deepEqual(args,{shop:store,operation:op});return {data:next,error:null};
 }};
 assert.equal((await readOperationalDecision(db,store,op)).allowed,false);
 next=response(true,"r2");
 const permitted=await readOperationalDecision(db,store,op);
 assert.equal(permitted.allowed,true);
 assert.equal(permitted.revision,"r2");
 assert.equal(permitted.limits.maxPhotosPerProduct,10);
 assert.equal(calls,2);
 next=response(false,"r3","COMMERCIAL_CONTRACT_EXPIRED");
 assert.equal((await readOperationalDecision(db,store,op)).code,"COMMERCIAL_CONTRACT_EXPIRED");
 assert.equal(calls,3);
});
test("unavailable provider or RPC always denies without fallback",async()=>{
 const db={rpc:async()=>({data:null,error:{code:"42883"}})};
 const result=await readOperationalDecision(db,store,op);
 assert.equal(result.code,"COMMERCIAL_NOT_READY");
 const http=commercialErrorResponse(result);
 assert.equal(http.status,503);
 assert.deepEqual(await http.json(),{code:"COMMERCIAL_NOT_READY",message:commercialMessages.COMMERCIAL_NOT_READY});
 assert.equal((await readOperationalDecision({rpc:()=>{throw Error("network")}},store,op)).allowed,false);
 assert.equal((await readOperationalDecision(db,"invalid",op)).allowed,false);
});

test("Adão adapter SQL is one complete canonical reader without category/variation pricing",async()=>{
 const sql=await readFile("docs/reconstrucao/felipe/operational-access-adao-adapter.proposed.sql","utf8");
 const importer=await readFile("docs/reconstrucao/felipe/operational-import.proposed.sql","utf8");
 assert.equal((sql.match(/CREATE OR REPLACE FUNCTION public\.commercial_operational_access/g)||[]).length,1);
 assert.equal((sql.match(/END \$body\$;/g)||[]).length,1);
 assert.equal((sql.match(/\bCOMMIT;/g)||[]).length,1);
 assert.match(sql,/commercial_private\.rights\(shop\)/);
 assert.match(sql,/jsonb_typeof\(state->'limits'->'products'\) IS DISTINCT FROM 'number'/);
 assert.doesNotMatch(sql,/merchant_paid_access\(/);
 assert.doesNotMatch(importer,/maxCategories|maxVariantsPerProduct/);
 assert.match(importer,/SELECT payload_hash INTO receipt_prior FROM public\.catalog_imports/);
 assert.match(importer,/OPERATION_IMPORT_DIGEST_COLLISION/);
 assert.match(importer,/REVOKE INSERT,UPDATE,DELETE ON public\.catalog_imports/);
 assert.match(importer,/count\(DISTINCT photo\)/);
});
