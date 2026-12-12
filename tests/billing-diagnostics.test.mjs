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
    runScheduledJob({...job,name:"bling"},trace.correlationId,()=>new Response(null,{status:200})),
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

test("webhook failure diagnostics expose only the stage, category and status", async t => {
  const { webhookFailureReporter, providerFailureOutcome } = await import("../src/features/platform-subscription/billing-diagnostics.ts");
  const records = [];
  t.mock.method(console, "warn", message => records.push(JSON.parse(message)));
  const report = webhookFailureReporter();
  report("authentication", 401, Error("BILLING_WEBHOOK_CONFIGURATION"));
  report("payload", 400, Error("INVALID_ACCOUNT"));
  report("admission", 503, Error("BILLING_INBOX_SCHEMA_MISMATCH"));
  report("admission", 503, Error("private provider response"));
  assert.deepEqual(records.map(r => [r.event, r.stage, r.category, r.httpStatus]), [
    ["billing_webhook", "authentication", "configuration", 401],
    ["billing_webhook", "payload", "event_account", 400],
    ["billing_webhook", "admission", "schema", 503],
    ["billing_webhook", "admission", "exception", 503],
  ]);
  assert(!JSON.stringify(records).includes("private provider response"));
  assert.deepEqual(providerFailureOutcome(429), {result:"failed",category:"http",httpStatus:429});
  assert.deepEqual(providerFailureOutcome(999), {result:"failed",category:"exception"});
});
