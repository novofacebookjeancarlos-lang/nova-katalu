import { timingSafeEqual } from "node:crypto";
import { adminDb, asaasEnvironment } from "../../lib/asaas.server";
import {sendUpgradeEmails} from "./upgrade-email.server";
import { reconcileUpgradeCancellations } from "./upgrade-cancellation.server";
import { assertBillingEnvironment } from "./billing-environment.server";
import { reconcileIncrementally } from "./billing-incremental-reconcile.server.ts";
import { drainBillingQueue } from "./billing-durable-queue.server.ts";
import { billingControls, canReconcileUpgradeCancellations } from "./billing-durable-policy.ts";

import { reconcileLegacyBilling } from "./billing-legacy-reconcile.server";

export async function billingReconcile(request: Request) {
    const expected = Buffer.from(process.env.BILLING_JOB_TOKEN ?? "");
    const supplied = Buffer.from(request.headers.get("x-billing-job-token") ?? "");
    if (expected.length < 24 || expected.length !== supplied.length ||
        !timingSafeEqual(expected, supplied)) return new Response(null, { status: 401 });

    const db = adminDb();
    const environment = asaasEnvironment();
    try { await assertBillingEnvironment(db,environment); }
    catch { return Response.json({ error: "Ambiente financeiro não conferido." }, { status: 503 }); }
    // O cron existente atualiza os upgrades vencidos em lotes indexados.
    // A autorização por data é independente da execução desta rotina.
    let checked = 0;
    let failures = await drainBillingQueue(db,environment).catch(()=>1);
    const controls=billingControls();
    if(!controls.reconcile)return Response.json({checked,failures},{status:failures?503:200,headers:{"Cache-Control":"no-store"}});
    const expiry = await db.rpc("expire_due_upgrades", { environment, batch_size: 200 });
    if (expiry.error) failures++;
    const holds=await db.rpc("expire_personalized_plans",{batch_size:200});
    if(holds.error)failures++;
    if (canReconcileUpgradeCancellations(environment))
      failures+=await reconcileUpgradeCancellations(db,environment).catch(()=>1);
    if(controls.configurationPresent||controls.admit){
      const scan=await reconcileIncrementally(db,environment).catch(()=>({done:0,failed:1}));
      failures+=scan.failed;checked+=scan.done;
      if(controls.maintenance){const maintenance=await sendUpgradeEmails(db,environment).catch(()=>1);failures+=maintenance;}
      return Response.json({checked,failures},{status:failures?503:200,headers:{"Cache-Control":"no-store"}});
    }
    return reconcileLegacyBilling(db,environment,failures,controls.maintenance);
}
