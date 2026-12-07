import assert from "node:assert/strict";
import test from "node:test";
import {runMarketplaceCron} from "../src/features/marketplace/cron-runner.server.ts";
import {marketplaceRegistrations} from "../src/features/marketplace/registry.server.ts";
import {shopeeRegistration} from "../src/features/marketplace/adapters/shopee/index.ts";
import {tiktokShopRegistration} from "../src/features/marketplace/adapters/tiktok_shop/index.ts";

test("one registry, no ready real channel",()=>{
  assert.deepEqual(marketplaceRegistrations,[shopeeRegistration,tiktokShopRegistration]);
  assert(marketplaceRegistrations.every(r=>!r.sandboxReady));
});
for(const registration of marketplaceRegistrations){
  const {adapter}=registration;
  test(adapter.channel+": even enabled flag cannot run unavailable adapter",async()=>{
    assert.equal(registration.status,"not_homologated");
    const fail=()=>{throw Error("unexpected DB IO");};
    const ports=new Proxy({},{get:fail});
    const result=await runMarketplaceCron([{adapter,ports,enabled:true,sandboxReady:registration.sandboxReady}]);
    assert.deepEqual(result,{claimed:0,completed:0,deferred:0,scheduled:0,failures:0});
  });
  test(adapter.channel+": direct calls fail closed",async()=>{
    assert.equal(await adapter.verifyWebhook(new Request("https://fixture.invalid")),null);
    await assert.rejects(adapter.fetchOrder("",{},""),{message:"UNSUPPORTED_OPERATION"});
    await assert.rejects(adapter.execute("",{}),{message:"UNSUPPORTED_OPERATION"});
    await assert.rejects(registration.refresh({},""),{message:"UNSUPPORTED_OPERATION"});
  });
}
