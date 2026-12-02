import { timingSafeEqual } from "node:crypto";
import { createFileRoute } from "@tanstack/react-router";
import { adminDb, asaas, asaasEnvironment, settle, settleVerifiedLinkedCharge, type Charge } from "../lib/asaas.server";
import { assertBillingEnvironment } from "../features/platform-subscription/billing-environment.server";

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
    const fastSettling = process.env.BILLING_RECONCILE_FAST_SETTLE === "on";
    let checked = 0;
    let failures = 0;
    for (let from = 0; from < MAX_SUBSCRIPTIONS; from += PAGE) {
      const { data, error } = await db.from("subscriptions").select("provider_id")
        .eq("provider_environment",environment).not("provider_id", "is", null).order("store_id").range(from, from + PAGE - 1);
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
            if (!Array.isArray(page.data) || (page.hasMore && page.data.length === 0))
              throw new Error("Paginação inconsistente no Asaas.");
            for (const charge of page.data) {
              if (charge.subscription !== row.provider_id) throw new Error("Assinatura divergente.");
              const event = `reconcile:${charge.id}:${charge.status}`;
              if (fastSettling) await settleVerifiedLinkedCharge(db,event,charge,observedAt);
              else await settle(event,charge,observedAt);
            }
            offset += page.data.length;
            more = page.hasMore;
          }
          if (more) throw new Error("Limite de paginação atingido; conciliação incompleta.");
        } catch {
          failures++;
        }
      }
      if (data.length < PAGE) return Response.json({ checked, failures }, {
        status: failures ? 503 : 200, headers: { "Cache-Control": "no-store" },
      });
    }
    // Nunca afirmar sucesso enquanto existir a possibilidade de páginas omitidas.
    return Response.json({ checked, failures: failures + 1, error: "Limite operacional atingido." }, {
      status: 503, headers: { "Cache-Control": "no-store" },
    });
  } } },
});
