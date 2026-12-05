import test from "node:test";
import assert from "node:assert/strict";
import {synchronizePlanCancellation} from "../src/features/platform-subscription/recurrence-provider.server.ts";
const intent={action:"cancel",subscriptionId:"sub_test",customerId:"cus_test",shopId:"shop",dueOn:"2026-12-25",operationId:"op",verified:false};
const fixture=(lost=false,bad=false,prior=false)=>{
 let deleted=false,deletes=0;
 const invoice={id:"pay_future",subscription:"sub_test",customer:"cus_test",dueDate:prior?"2026-11-25":intent.dueOn,status:"PENDING",value:14.9};
 const request=async(path,init)=>{
  if(path.startsWith("/subscriptions?"))return {hasMore:false,data:[{id:bad?"sub_other":"sub_test",customer:"cus_test",externalReference:"vitrina-shop",cycle:"MONTHLY",billingType:"PIX",deleted}]};
  if(path.includes("/payments?"))return {hasMore:false,data:deleted?[]:[invoice]};
  if(init?.method==="DELETE"){deletes++;deleted=true;if(lost)throw Error("timeout");return {id:"sub_test",deleted:true};}
  throw Error("unexpected");
 };
 return {request,count:()=>deletes};
};
test("verified base cancellation, future invoices observed and DELETE timeout recovered without repeated deletion",async()=>{
 const f=fixture(true),observed=[];
 await assert.rejects(synchronizePlanCancellation(f.request,intent,async id=>observed.push(id)),/timeout/);
 assert.equal((await synchronizePlanCancellation(f.request,intent,async id=>observed.push(id))).effectiveOn,intent.dueOn);
 assert.equal(f.count(),1);assert.deepEqual(observed,["pay_future"]);
});
test("wrong subscription and unresolved older invoice are denied without DELETE",async()=>{
 for(const f of [fixture(false,true),fixture(false,false,true)]){
  await assert.rejects(synchronizePlanCancellation(f.request,intent,async()=>{}),/BILLING_CANCEL/);assert.equal(f.count(),0);
 }
});
