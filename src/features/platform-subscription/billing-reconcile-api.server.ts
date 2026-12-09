import { timingSafeEqual } from "node:crypto";
import { adminDb, asaasEnvironment } from "../../lib/asaas.server";
import { assertBillingEnvironment } from "./billing-environment.server";
import { reconcileIncrementally } from "./billing-incremental-reconcile.server.ts";
import { drainBillingQueue } from "./billing-durable-queue.server.ts";
import { billingControls } from "./billing-durable-policy.ts";
import { refreshDomainRoutes } from "../custom-domain/domain-routing.server.ts";
import { dispatchDueTrialBilling } from "../commercial-core/trial-billing-dispatch.server.ts";

import { billingTrace, observeBillingStep, failureCountOutcome } from "./billing-diagnostics.ts";

export async function billingReconcile(request: Request) {
    const expected = Buffer.from(process.env.BILLING_JOB_TOKEN ?? "");
    const supplied = Buffer.from(request.headers.get("x-billing-job-token") ?? "");
    if (expected.length < 24 || expected.length !== supplied.length ||
        !timingSafeEqual(expected, supplied)) return new Response(null, { status: 401 });

    const trace = billingTrace("billing", request.headers.get("x-katalu-cron-correlation"));
    const context = await observeBillingStep(trace, "environment", async () => {
      const db = adminDb();
      const environment = asaasEnvironment();
      await assertBillingEnvironment(db, environment);
      return { db, environment };
    }, () => ({ result: "ok" }), "environment").catch(() => null);
    if (!context) return Response.json({ error: "Ambiente financeiro não conferido." }, { status: 503 });
    const { db, environment } = context;
    const controls=billingControls();
    let failures=await observeBillingStep(trace,"durable_queue",()=>drainBillingQueue(db,environment,trace),failureCountOutcome).catch(()=>1);
    let checked=0;
    if(controls.reconcile){
      const trial=await observeBillingStep(trace,"trial_billing_dispatch",()=>dispatchDueTrialBilling(db,environment),r=>failureCountOutcome(r.failed,r.done)).catch(()=>({done:0,failed:1}));
      failures+=trial.failed;checked+=trial.done;
      const scan=await observeBillingStep(trace,"incremental_scan",()=>reconcileIncrementally(db,environment,trace),r=>failureCountOutcome(r.failed,r.done)).catch(()=>({done:0,failed:1}));
      failures+=scan.failed;checked+=scan.done;
    }
    // Domain projections expire independently of financial events. Keep them
    // refreshed even when no payment or publication event has occurred.
    if(process.env.KATALU_CUSTOM_DOMAINS_ENABLED==="true"&&process.env.BILLING_DOMAIN_PROJECTION_APPROVED==="true"){
      const domainFailures=await observeBillingStep(trace,"domain_route_refresh",()=>refreshDomainRoutes(db),failureCountOutcome).catch(()=>1);
      failures+=domainFailures;
    }
    return Response.json({checked,failures},{status:failures?503:200,headers:{"Cache-Control":"no-store"}});
}
