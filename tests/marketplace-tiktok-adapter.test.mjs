import test from "node:test";
import assert from "node:assert/strict";
import {createTikTokSandboxAdapter} from "../src/features/marketplace/adapters/tiktok_shop/sandbox-adapter.server.ts";
import {runMarketplaceBatch} from "../src/features/marketplace/engine.server.ts";
const scope={storeId:"fixture-store",channel:"tiktok_shop",environment:"sandbox",accountId:"123"};
const projection={listingId:"fixture-listing",version:2,quantity:3,externalListingId:"456",externalVariantId:"789",externalProductId:null};
const job={id:"fixture-job",scope,kind:"stock",jobKey:"fixture-key",resourceKey:projection.listingId,attempts:1,leaseId:"fixture-lease",desiredVersion:2};
function fixture({lost=false,mismatch=false,approved=true,other=false}={}){
 let writes=0,reads=0,remote=2,claimed=false,finished;
 const adapter=createTikTokSandboxAdapter({
  app:{appKey:"fixture-app",appSecret:"fixture-secret",serviceId:"fixture-service"},
  now:()=>1700000000,connection:async()=>({sandboxAppVerified:approved,scopes:["seller.authorization.info","seller.product.basic","seller.product.write"]}),
  warehouse:async()=>({warehouseId:"321",currentQuantity:2}),
  send:async req=>{
   const path=new URL(req.url).pathname;
   if(path==="/authorization/202309/shops")return Response.json({code:0,data:{shops:[{id:other?"999":"123",region:"BR",cipher:"fixture-cipher"}]}});
   if(path.endsWith("/inventory/search")){
    reads++;
    return Response.json({code:0,data:{inventory:[{product_id:"456",skus:[{id:"789",total_available_quantity:remote,warehouse_inventory:[{warehouse_id:"321",available_quantity:remote}]}]}]}});
   }
   assert.equal(path,"/product/202309/products/456/inventory/update");writes++;
   assert.equal((await req.json()).skus[0].inventory[0].quantity,3);
   remote=mismatch?2:3;
   if(lost)throw Error("fixture lost");
   return Response.json({code:0,data:{}});
  }
 });
 const ports={resolveAccount:async()=>scope,allowed:async()=>true,getAccess:async()=>"fixture-access",
  claim:async()=>{if(claimed)return null;claimed=true;return job;},
  stockPayload:async()=>projection,finish:async(_job,result)=>{finished=result;return true;}};
 return {adapter,ports,stats:()=>({writes,reads,finished})};
}
test("TikTok protocol executes through the shared motor, ack only after readback",async()=>{
 const f=fixture();assert.equal((await runMarketplaceBatch(f.adapter,f.ports,"sandbox")).completed,1);
 assert.deepEqual(f.stats(),{writes:1,reads:2,finished:{state:"done",stockAck:{listingId:projection.listingId,version:2,quantity:3}}});
});
test("TikTok unknown delivery or readback mismatch quarantines, no duplicate write",async()=>{
 for(const opts of [{lost:true},{mismatch:true}]){
  const f=fixture(opts);assert.equal((await runMarketplaceBatch(f.adapter,f.ports,"sandbox")).deferred,1);
  assert.equal(f.stats().writes,1);assert.equal(f.stats().finished.state,"quarantined");assert.equal(f.stats().finished.code,"AMBIGUOUS_WRITE");
 }
});
test("TikTok app attestation and seller identity must match before write",async()=>{
 for(const opts of [{approved:false},{other:true}]){
  const f=fixture(opts);assert.equal((await runMarketplaceBatch(f.adapter,f.ports,"sandbox")).deferred,1);
  assert.equal(f.stats().writes,0);assert.equal(f.stats().finished.state,"quarantined");
 }
});
