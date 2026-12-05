import test from "node:test";
import assert from "node:assert/strict";
import {prorateRecurringItem} from "../src/features/platform-subscription/recurrence-policy.ts";
import {synchronizeRecurrence} from "../src/features/platform-subscription/recurrence-provider.server.ts";
const cycle={cycleStart:"2026-11-25",cycleEndExclusive:"2026-12-25",now:new Date("2026-12-05T15:00:00Z")};
test("R$ 3,33 below R$ 5 requires next renewal, no Pix",()=>{
 const q=prorateRecurringItem({...cycle,monthlyCents:500});
 assert.equal(q.proportionalCents,333);assert.equal(q.chargeCents,0);assert.equal(q.mode,"next_renewal");assert.equal(q.effectiveOn,"2026-12-25");
});
test("integer rounding, leap-year dates, São Paulo and explicit trial policy",()=>{
 assert.equal(prorateRecurringItem({...cycle,monthlyCents:1000}).chargeCents,667);
 const q=prorateRecurringItem({monthlyCents:2900,cycleStart:"2028-02-01",cycleEndExclusive:"2028-03-01",now:new Date("2028-02-02T02:59:59Z")});
 assert.equal(q.remainingDays,29);assert.equal(q.chargeCents,2900);
 assert.equal(prorateRecurringItem({...cycle,monthlyCents:1000,trial:true}).chargeCents,0);
 assert.throws(()=>prorateRecurringItem({...cycle,monthlyCents:1.2}));
 assert.throws(()=>prorateRecurringItem({...cycle,monthlyCents:1000,cycleEndExclusive:"2026-12-32"}));
});
const intent={subscriptionId:"sub_fixture",customerId:"cus_fixture",shopId:"shop",previousCents:1990,nextCents:2490,dueOn:"2026-12-25"};
const makeInvoice=(status,dueDate,value)=>({id:"pay_fixture",subscription:intent.subscriptionId,customer:intent.customerId,status,dueDate,value});
function fixture({items=[],lost=false,after=[]}={}){
 let value=19.9,puts=0;
 const request=async(path,init)=>{
  if(path.includes("/payments?"))return {data:puts&&after.length?after:items,hasMore:false};
  if(init?.method==="PUT"){puts++;assert.deepEqual(JSON.parse(init.body),{value:24.9,updatePendingPayments:false});value=24.9;if(lost)throw Error("timeout");}
  return {id:intent.subscriptionId,customer:intent.customerId,externalReference:"vitrina-shop",status:"ACTIVE",cycle:"MONTHLY",billingType:"PIX",value,nextDueDate:intent.dueOn};
 };
 return {request,puts:()=>puts};
}
test("unissued invoice updates existing subscription only, preserves paid invoice",async()=>{
 const f=fixture({items:[makeInvoice("RECEIVED","2026-11-25",19.9)]});
 assert.equal((await synchronizeRecurrence(f.request,intent)).verifiedCents,2490);assert.equal(f.puts(),1);
});
test("paid divergent invoice and current overdue are explicit reconciliation",async()=>{
 for(const i of [makeInvoice("RECEIVED",intent.dueOn,19.9),makeInvoice("OVERDUE","2026-11-25",19.9)]){
  const f=fixture({items:[i]});await assert.rejects(synchronizeRecurrence(f.request,intent),/BILLING_(FUTURE|CURRENT)/);assert.equal(f.puts(),0);
 }
});
test("lost update response recovers by GET without repeating PUT",async()=>{
 const f=fixture({lost:true});await assert.rejects(synchronizeRecurrence(f.request,intent),/timeout/);
 assert.equal((await synchronizeRecurrence(f.request,intent)).verifiedCents,2490);assert.equal(f.puts(),1);
});
test("invoice generated concurrently after PUT is not falsely confirmed",async()=>{
 const f=fixture({after:[makeInvoice("PENDING",intent.dueOn,19.9)]});
 await assert.rejects(synchronizeRecurrence(f.request,intent),/BILLING_INVOICE_IDENTITY|BILLING_FUTURE_INVOICE_DIVERGENCE/);assert.equal(f.puts(),1);
});

test("existing next invoice is updated individually, never with bulk pending flag",async()=>{
 let value=19.9,invoice=makeInvoice("PENDING",intent.dueOn,19.9),writes=[];
 const request=async(path,init)=>{
  if(path.includes("/payments?"))return {data:[invoice],hasMore:false};
  if(path==="/payments/pay_fixture"){
   if(init?.method==="PUT"){writes.push(["payment",JSON.parse(init.body)]);invoice={...invoice,value:24.9}}
   return invoice;
  }
  if(init?.method==="PUT"){writes.push(["subscription",JSON.parse(init.body)]);value=24.9;}
  return {id:intent.subscriptionId,customer:intent.customerId,externalReference:"vitrina-shop",status:"ACTIVE",cycle:"MONTHLY",billingType:"PIX",value,nextDueDate:intent.dueOn};
 };
 assert.equal((await synchronizeRecurrence(request,intent)).verifiedCents,2490);
 assert.deepEqual(writes,[["subscription",{value:24.9,updatePendingPayments:false}],["payment",{value:24.9}]]);
 await synchronizeRecurrence(request,intent);assert.equal(writes.length,2);
});
