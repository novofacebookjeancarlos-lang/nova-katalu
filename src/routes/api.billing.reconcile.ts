import { timingSafeEqual } from "node:crypto";
import { createFileRoute } from "@tanstack/react-router";
import { adminDb, asaas, asaasEnvironment, settle, type Charge } from "../lib/asaas.server";
import {sendUpgradeEmails} from "../features/platform-subscription/upgrade-email.server";
import {refreshDomainRoutes} from "../features/custom-domain/domain-routing.server";
import { reconcileUpgradeCancellations } from "../features/platform-subscription/upgrade-cancellation.server";
import { assertBillingEnvironment } from "../features/platform-subscription/billing-environment.server";
import { reconcileIncrementally } from "../features/platform-subscription/billing-incremental-reconcile.server.ts";
import { reconcileAITopups } from "../features/merchant-ai/topups.server.ts";
import { drainBillingQueue } from "../features/platform-subscription/billing-durable-queue.server.ts";
import { billingControls, canReconcileUpgradeCancellations } from "../features/platform-subscription/billing-durable-policy.ts";

const PAGE = 200;
const MAX_SUBSCRIPTIONS = 10000;
const MAX_PAYMENTS_PER_SUBSCRIPTION = 10000;

export const Route = createFileRoute("/api/billing/reconcile")({
  server: { handlers: { POST: async ({ request }) => {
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
    failures+=await reconcileAITopups(db,environment).catch(()=>1);
    for (let from = 0; from < MAX_SUBSCRIPTIONS; from += PAGE) {
      const { data, error } = await db.from("subscriptions").select("provider_id")
        .eq("provider_environment",environment).is("cancellation_confirmed_at",null).not("provider_id", "is", null).order("id").range(from, from + PAGE - 1);
      if (error || !data) return Response.json({
        checked, failures: failures + 1, error: "Leitura de assinaturas incompleta.",
      }, { status: 503, headers: { "Cache-Control": "no-store" } });
      for (const row of data) {
        checked++;
        try {
          let offset = 0;
          let more = true;
          while (more && offset < MAX_PAYMENTS_PER_SUBSCRIPTION) {
            const observedAt = new Date().toISOString();
            const page = await asaas<{ data: Charge[]; hasMore: boolean }>(
              `/subscriptions/${encodeURIComponent(row.provider_id)}/payments?limit=100&offset=${offset}`,
            );
            if (!Array.isArray(page.data) || typeof page.hasMore !== "boolean" || (page.hasMore && page.data.length === 0))
              throw new Error("Paginação inconsistente no Asaas.");
            for (const charge of page.data) {
              try {
                if (charge.subscription !== row.provider_id) throw new Error("Assinatura divergente.");
                await settle(`reconcile:${charge.id}:${charge.deleted===true?"DELETED":charge.status}`, charge, observedAt);
              } catch { failures++; }
            }
            offset += page.data.length;
            more = page.hasMore;
          }
          if (more) throw new Error("Limite de paginação atingido; conciliação incompleta.");
        } catch {
          failures++;
        }
      }
      if (data.length < PAGE) {
        // Periodic repair of projections and email must not precede the financial reconciliation.
        const maintenance=controls.maintenance?await Promise.allSettled([refreshDomainRoutes(db),sendUpgradeEmails(db,environment)]):[];
        failures+=maintenance.reduce((sum,result)=>sum+(result.status==="fulfilled"?result.value:1),0);
        return Response.json({ checked, failures }, {
          status: failures ? 503 : 200, headers: { "Cache-Control": "no-store" },
        });
      }
    }
    // Nunca afirmar sucesso enquanto existir a possibilidade de páginas omitidas.
    return Response.json({ checked, failures: failures + 1, error: "Limite operacional atingido." }, {
      status: 503, headers: { "Cache-Control": "no-store" },
    });
  } } },
});
