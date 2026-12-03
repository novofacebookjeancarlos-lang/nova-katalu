import {test} from "node:test";
import assert from "node:assert/strict";
import {ensurePlanProvider} from "../src/features/platform-subscription/plan-provider.server.ts";
const shop="20000000-0000-4000-8000-000000000001",actor="10000000-0000-4000-8000-000000000001";
const due="2027-01-02",amount=2290;
const identity={name:"Loja Teste",cpfCnpj:"12345678901",email:"teste@example.test"};
const trial={shop,actor,due,amount};
function fixture({remoteDue=due,remoteValue=22.9,invoice=true,failPost=false,found=false}={}){
 const row={id:"contract",store_id:shop,kind:"plan",provider_id:null,customer_ref:"cus_test",monthly_cents:amount,first_due_on:due,creating_since:null};
 const remote={id:"sub_test",customer:"cus_test",externalReference:"vitrina-"+shop,cycle:"MONTHLY",billingType:"PIX",status:"ACTIVE",value:remoteValue,nextDueDate:remoteDue};
 const payment={id:"pay_test",subscription:"sub_test",status:"PENDING",value:22.9,dueDate:due,billingType:"PIX"};
 const calls=[],rpc=[],settled=[];
 let exists=found,fail=failPost;
 const db={row,from(name){assert.equal(name,"subscriptions");let patch=null;const filters=[];const query={select(){return this},update(v){patch=v;return this},eq(k,v){filters.push([k,v]);return this},is(k,v){filters.push([k,v]);return this},single(){return Promise.resolve(run())},maybeSingle(){return Promise.resolve(run())},then(ok,no){return Promise.resolve(run()).then(ok,no)}};function run(){if(filters.some(([k,v])=>row[k]!==v))return {data:null,error:null};if(patch)Object.assign(row,patch);return {data:{...row},error:null};}return query;},async rpc(name,args){rpc.push({name,args});return {data:true,error:null}}};
 const deps={async getCustomer(){return "cus_test"},async asaas(path,init){calls.push({path,init});if(path.startsWith("/subscriptions?"))return {data:exists?[remote]:[],hasMore:false};if(path==="/subscriptions"&&init?.method==="POST"){exists=true;if(fail){fail=false;throw Error("timeout");}return remote;}if(path.endsWith("/payments?limit=100"))return {data:invoice?[payment]:[],hasMore:false};if(path==="/subscriptions/sub_test")return remote;throw Error("unexpected path");},async settle(event,charge){settled.push({event,charge})}};
 return {db,deps,calls,rpc,settled};
}
test("assinatura PIX real é programada em 30 dias e a cortesia só é confirmada após verificação",async()=>{
 const f=fixture();await ensurePlanProvider(f.db,shop,{...f.db.row},identity,due,trial,f.deps);
 const post=f.calls.find(x=>x.init?.method==="POST");
 assert.deepEqual(JSON.parse(post.init.body),{customer:"cus_test",externalReference:"vitrina-"+shop,cycle:"MONTHLY",billingType:"PIX",value:22.9,nextDueDate:due});
 assert.equal(f.db.row.provider_id,"sub_test");assert.equal(f.settled[0].charge.status,"PENDING");
 assert.deepEqual(f.rpc,[{name:"confirm_trial_billing",args:{shop,actor,provider:"sub_test",amount,due}}]);
 await ensurePlanProvider(f.db,shop,{...f.db.row},identity,due,trial,f.deps);
 assert.equal(f.calls.filter(x=>x.init?.method==="POST").length,1);
});
test("timeout recupera pela referência sem duplicar assinatura; valor ou vencimento incorretos nunca liberam",async()=>{
 const f=fixture({failPost:true});await assert.rejects(ensurePlanProvider(f.db,shop,{...f.db.row},identity,due,trial,f.deps),/timeout/);
 assert.equal(f.rpc.length,0);assert.notEqual(f.db.row.creating_since,null);
 await ensurePlanProvider(f.db,shop,{...f.db.row},identity,due,trial,f.deps);assert.equal(f.calls.filter(x=>x.init?.method==="POST").length,1);
 for(const config of [{remoteValue:5},{remoteDue:"2026-12-03",invoice:false}]){
  const bad=fixture(config);await assert.rejects(ensurePlanProvider(bad.db,shop,{...bad.db.row},identity,due,trial,bad.deps));assert.equal(bad.rpc.length,0);assert.equal(bad.settled.length,0);
 }
 const pending=fixture({invoice:false});await ensurePlanProvider(pending.db,shop,{...pending.db.row},identity,due,trial,pending.deps);assert.equal(pending.rpc.length,1);assert.equal(pending.settled.length,0);
});
