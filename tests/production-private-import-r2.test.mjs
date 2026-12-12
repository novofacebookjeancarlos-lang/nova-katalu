import {test} from "node:test";
import assert from "node:assert/strict";
import {privateImportBucket,productionWorkerConfig} from "../scripts/fundacao/configure-production-worker.mjs";
import {ensurePrivateImportBucket} from "../scripts/fundacao/provision-private-import-r2.mjs";

test("native R2 staging binding is unique and unrelated to the final bucket",()=>{
 const worker=productionWorkerConfig({vars:{},triggers:{crons:[]},observability:{}});
 assert.deepEqual(worker.r2_buckets,[{binding:"KATALU_PRIVATE_IMPORT_R2",bucket_name:privateImportBucket}]);
 assert.notEqual(privateImportBucket,"kataluu-media");
 assert.equal(productionWorkerConfig(worker).r2_buckets.length,1);
 assert.throws(()=>productionWorkerConfig({r2_buckets:[{binding:"KATALU_PRIVATE_IMPORT_R2",bucket_name:"kataluu-media"}]}));
});
test("R2 provisioner is idempotent and fails on missing production permission",async()=>{
 const account="a".repeat(32);let count=0;
 const mocked=async(_url,request)=>{
  count++;
  if(count===1)return Response.json({success:false},{status:404});
  return Response.json({success:true,result:{name:privateImportBucket}});
 };
 assert.equal(await ensurePrivateImportBucket(account,"unit-test",mocked),"created");
 assert.equal(count,3);
 assert.equal(await ensurePrivateImportBucket(account,"unit-test",async()=>Response.json({success:true,result:{name:privateImportBucket}})),"existing");
 await assert.rejects(()=>ensurePrivateImportBucket(account,"unit-test",async()=>Response.json({success:false},{status:403})),/R2_TEMP_LOOKUP_FAILED_HTTP_403/);
});
