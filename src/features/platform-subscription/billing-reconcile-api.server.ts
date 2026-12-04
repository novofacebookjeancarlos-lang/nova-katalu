import { timingSafeEqual } from "node:crypto";
import { adminDb, asaasEnvironment } from "../../lib/asaas.server";
import {sendUpgradeEmails} from "./upgrade-email.server";
import { reconcileUpgradeCancellations } from "./upgrade-cancellation.server";
import { assertBillingEnvironment } from "./billing-environment.server";
import { reconcileIncrementally } from "./billing-incremental-reconcile.server.ts";
import { drainBillingQueue } from "./billing-durable-queue.server.ts";
import { billingControls, canReconcileUpgradeCancellations } from "./billing-durable-policy.ts";

import { reconcileLegacyBilling } from "./billing-legacy-reconcile.server";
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
    // O cron existente atualiza os upgrades vencidos em lotes indexados.
    // A autorização por data é independente da execução desta rotina.
    let checked = 0;
    let failures = await observeBillingStep(trace,"durable_queue",()=>drainBillingQueue(db,environment,trace),failureCountOutcome).catch(()=>1);
    const controls=billingControls();
    if(!controls.reconcile)return Response.json({checked,failures},{status:failures?503:200,headers:{"Cache-Control":"no-store"}});
    const expiry = await observeBillingStep(trace,"expire_upgrades",()=>db.rpc("expire_due_upgrades", { environment, batch_size: 200 }),r=>({result:r.error?"failed":"ok",category:r.error?"rpc":undefined,httpStatus:r.status}),"rpc");
    if (expiry.error) failures++;
    const holds=await observeBillingStep(trace,"expire_personalized_plans",()=>db.rpc("expire_personalized_plans",{batch_size:200}),r=>({result:r.error?"failed":"ok",category:r.error?"rpc":undefined,httpStatus:r.status}),"rpc");
    if(holds.error)failures++;
    if (canReconcileUpgradeCancellations(environment))
      failures+=await observeBillingStep(trace,"upgrade_cancellations",()=>reconcileUpgradeCancellations(db,environment),failureCountOutcome).catch(()=>1);
    if(controls.configurationPresent||controls.admit){
      const scan=await observeBillingStep(trace,"incremental_scan",()=>reconcileIncrementally(db,environment,trace),r=>failureCountOutcome(r.failed,r.done)).catch(()=>({done:0,failed:1}));
      failures+=scan.failed;checked+=scan.done;
      if(controls.maintenance){const maintenance=await observeBillingStep(trace,"upgrade_emails",()=>sendUpgradeEmails(db,environment),failureCountOutcome).catch(()=>1);failures+=maintenance;}
      return Response.json({checked,failures},{status:failures?503:200,headers:{"Cache-Control":"no-store"}});
    }
    return observeBillingStep(trace,"legacy_reconciliation",()=>reconcileLegacyBilling(db,environment,failures,controls.maintenance,trace),r=>({result:r.ok?"ok":"failed",category:r.ok?undefined:"reported_failure",httpStatus:r.status}));
}
