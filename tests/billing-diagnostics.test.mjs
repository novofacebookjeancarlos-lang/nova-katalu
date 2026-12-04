import { test } from "node:test";
import assert from "node:assert/strict";
import { billingTrace, failureCountOutcome, observeBillingStep, runScheduledJob } from "../src/features/platform-subscription/billing-diagnostics.ts";

test("scheduled failures retain correlation and never expose credentials or provider bodies", async t => {
  const records=[];
  t.mock.method(console,"info",message=>records.push(JSON.parse(message)));
  t.mock.method(console,"warn",message=>records.push(JSON.parse(message)));
  const trace=billingTrace("billing","customer-secret");
  const token="private-token-never-log-123456";
  const job={name:"billing",path:"/api/billing/reconcile",header:"x-billing-job-token",token,enabled:true};
  const results=await Promise.allSettled([
    runScheduledJob(job,trace.correlationId,async request=>{
      assert.equal(request.headers.get(job.header),token);
      assert.equal(request.headers.get("x-katalu-cron-correlation"),trace.correlationId);
      return new Response("private-provider-body",{status:503});
    }),
    runScheduledJob({...job,name:"bling"},trace.correlationId,async()=>new Response(null,{status:200})),
    runScheduledJob({...job,name:"accountant",token:undefined},trace.correlationId,async()=>assert.fail("must not dispatch")),
    runScheduledJob({...job,name:"google-feed"},trace.correlationId,async()=>{throw Error("private-provider-body")}),
  ]);
  assert.deepEqual(results.map(r=>r.status),["rejected","fulfilled","rejected","rejected"]);
  assert(records.every(r=>r.correlationId===trace.correlationId));
  assert(records.some(r=>r.routine==="billing"&&r.httpStatus===503&&r.recoveryRequired));
  assert(records.some(r=>r.routine==="bling"&&r.result==="ok"));
  assert(records.some(r=>r.category==="configuration"));
  assert(records.some(r=>r.category==="transport"));
  assert(!/private-token|private-provider-body|customer-secret/.test(JSON.stringify(records)));
});
test("financial stage diagnostics preserve existing outcomes and exception identity", async t => {
  const records=[];
  t.mock.method(console,"info",message=>records.push(JSON.parse(message)));
  t.mock.method(console,"warn",message=>records.push(JSON.parse(message)));
  const trace=billingTrace("billing");
  assert.equal(await observeBillingStep(trace,"durable_queue",async()=>2,failureCountOutcome),2);
  const failure=Error("BILLING_DURABLE_SCHEMA_MISMATCH");
  await assert.rejects(observeBillingStep(trace,"incremental_scan",async()=>{throw failure},()=>({result:"ok"})),e=>e===failure);
  const summary={done:1,failed:1};
  assert.equal(await observeBillingStep(trace,"incremental_scan",async()=>summary,r=>failureCountOutcome(r.failed,r.done)),summary);
  assert.deepEqual(records.map(r=>[r.result,r.category]),[["failed","reported_failure"],["failed","schema"],["partial","reported_failure"]]);
});
