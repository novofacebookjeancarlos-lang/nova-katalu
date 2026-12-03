import test from "node:test";
import assert from "node:assert/strict";
import { ensureUpgradeProvider, upgradeReference } from "../src/features/platform-subscription/upgrade-provider.server.ts";
const contract = { id:"a0000000-0000-4000-8000-000000000001", store_id:"b0000000-0000-4000-8000-000000000001", kind:"domain", monthly_cents:499, customer_ref:"cus_fixture", provider_id:null, creating_since:null, provider_environment:"sandbox", first_due_on:"2026-12-03", status:"pending", cancel_at_period_end:false };
const remote = { id:"sub_fixture",customer:contract.customer_ref,externalReference:upgradeReference(contract.id),value:4.99,cycle:"MONTHLY",billingType:"PIX",deleted:false };
function fixture({found=[],customer=contract.store_id,claim=true,created=remote,fail=false}={}) {
  const calls=[]; const bindings=[];
  return { calls,bindings,deps:{ request:async(path,init)=>{
    calls.push({path,init});
    if(path.startsWith("/customers/"))return{id:contract.customer_ref,externalReference:customer};
    if(path.startsWith("/subscriptions?"))return{data:found,hasMore:false};
    if(path==="/subscriptions/sub_fixture")return remote;
    if(fail)throw new Error("timeout");
    return created;
  },claim:async()=>claim,bind:async(id)=>bindings.push(id) }};
}
test("cria somente depois de verificar pagador e reservar, preservando preço e vencimento",async()=>{
 const f=fixture(); assert.equal(await ensureUpgradeProvider(contract,f.deps),remote.id);
 const post=f.calls.find(c=>c.init?.method==="POST");
 assert.deepEqual(JSON.parse(post.init.body),{customer:contract.customer_ref,externalReference:remote.externalReference,cycle:"MONTHLY",billingType:"PIX",value:4.99,nextDueDate:contract.first_due_on});
 assert.deepEqual(f.bindings,[remote.id]);
});
test("recupera assinatura existente após timeout sem repetir POST",async()=>{
 const f=fixture({found:[remote]});
 assert.equal(await ensureUpgradeProvider({...contract,creating_since:"2026-12-03T00:00:00Z"},f.deps),remote.id);
 assert.ok(!f.calls.some(c=>c.init?.method==="POST"));
});
test("reserva incerta, concorrência e duplicatas bloqueiam POST",async()=>{
 for(const [local,opts] of [[{...contract,creating_since:"2026-12-03T00:00:00Z"},{}],[contract,{claim:false}],[contract,{found:[remote,remote]}]]){
  const f=fixture(opts); await assert.rejects(ensureUpgradeProvider(local,f.deps)); assert.ok(!f.calls.some(c=>c.init?.method==="POST"));
 }
});
test("pagador, referência, valor, ciclo e assinatura excluída divergentes não vinculam",async()=>{
 for(const opts of [{customer:"outra-loja"},{found:[{...remote,value:5.99}]},{found:[{...remote,externalReference:"outra"}]},{found:[{...remote,cycle:"YEARLY"}]},{found:[{...remote,deleted:true}]}]){
  const f=fixture(opts); await assert.rejects(ensureUpgradeProvider(contract,f.deps)); assert.deepEqual(f.bindings,[]);
 }
});
test("assinatura vinculada é consultada sem POST; timeout não vincula",async()=>{
 const a=fixture(); assert.equal(await ensureUpgradeProvider({...contract,provider_id:remote.id},a.deps),remote.id);
 assert.ok(!a.calls.some(c=>c.init?.method==="POST"));
 const b=fixture({fail:true}); await assert.rejects(ensureUpgradeProvider(contract,b.deps),/timeout/); assert.deepEqual(b.bindings,[]);
});
