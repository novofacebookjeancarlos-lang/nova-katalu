import { createFileRoute } from "@tanstack/react-router";
import { adminDb, asaas, asaasEnvironment } from "../lib/asaas.server";
import { amountForSalesMode } from "../features/platform-subscription/pricing.server";
import { betaAllowsAccess } from "../features/platform-subscription/access-status";
import { assertBillingEnvironment } from "../features/platform-subscription/billing-environment.server";
import {
  findRenewalInvoice, safeAsaasInvoiceUrl, type BillingOverview,
  type PlanOption, type RemoteInvoice,
} from "../features/platform-subscription/plan-account";

const reply = (status: number, data: object) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

function plans(): PlanOption[] {
  let catalogPrice: number | null = null;
  let storefrontPrice: number | null = null;
  try { catalogPrice = amountForSalesMode("catalog"); } catch { /* unconfigured */ }
  try { storefrontPrice = amountForSalesMode("storefront"); } catch { /* not released */ }
  return [
    {
      id: "catalog", title: "Catálogo", detail: "Venda por WhatsApp",
      monthlyCents: catalogPrice, available: catalogPrice !== null,
      features: ["Vitrine personalizada", "Produtos e categorias", "Pedidos por WhatsApp"],
    },
    {
      id: "storefront", title: "Loja Virtual", detail: "Checkout e entregas",
      monthlyCents: storefrontPrice, available: storefrontPrice !== null,
      features: ["Tudo do catálogo", "Pagamento pelo Mercado Pago", "Entrega pelo Melhor Envio"],
    },
  ];
}

export const Route = createFileRoute("/api/billing/account")({
  server: { handlers: { GET: async ({ request }) => {
    const token = request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];
    if (!token) return reply(401, { message: "Entre na sua conta." });
    try {
      const db = adminDb();
      const mode = asaasEnvironment();
      await assertBillingEnvironment(db,mode);
      const { data: auth, error: authError } = await db.auth.getUser(token);
      if (authError || !auth.user) return reply(401, { message: "Sessão expirada. Entre novamente." });
      const { data: store, error: storeError } = await db.from("stores")
        .select("id,slug,sales_mode,onboarding_step").eq("owner_id", auth.user.id)
        .limit(1).maybeSingle();
      if (storeError) throw storeError;
      if (!store) return reply(200, {
        store: null, subscription: null, pendingCharge: null, charges: [], plans: plans(), beta: null, sandbox: mode === "sandbox",
      } satisfies BillingOverview);
      const { data: subscription, error: subError } = await db.from("subscriptions")
        .select("status,paid_until,monthly_cents,provider_id,canceled_at,provider_environment")
        .eq("store_id", store.id).maybeSingle();
      if (subError) throw subError;
      const [history, unpaid, betaGrant] = await Promise.all([
        db.from("billing_charges").select("due_on,status,amount_cents")
          .eq("store_id", store.id).order("due_on", { ascending: false }).limit(12),
        db.from("billing_charges").select("due_on,status,amount_cents")
          .eq("store_id", store.id).in("status", ["pending","late"])
          .order("due_on", { ascending: true }).limit(1),
        db.from("beta_access_grants").select("valid_from,valid_until,revoked_at").eq("store_id",store.id).maybeSingle(),
      ]);
      if (history.error) throw history.error;
      if (unpaid.error) throw unpaid.error;
      if (betaGrant.error) throw betaGrant.error;
      const summary: BillingOverview = {
        store: { id: store.id, slug: store.slug, mode: store.sales_mode === "storefront" ? "storefront" : "catalog", onboardingStep: store.onboarding_step },
        subscription: subscription ? {
          status: (subscription.provider_id || subscription.paid_until || subscription.status !== "pending") && subscription.provider_environment !== mode ? "suspended" : subscription.status, paidUntil: subscription.paid_until,
          monthlyCents: subscription.monthly_cents, hasProvider: !!subscription.provider_id,
          environmentMismatch: !!(subscription.provider_id || subscription.paid_until || subscription.status !== "pending") && subscription.provider_environment !== mode,
        } : null,
        pendingCharge: unpaid.data?.[0] ? {
          dueOn: unpaid.data[0].due_on, status: unpaid.data[0].status,
          amountCents: unpaid.data[0].amount_cents,
        } : null,
        charges: (history.data ?? []).map(charge => ({
          dueOn: charge.due_on, status: charge.status, amountCents: charge.amount_cents,
        })),
        plans: plans(),
        beta: betaGrant.data ? { active: betaAllowsAccess(betaGrant.data), validUntil: betaGrant.data.valid_until, revoked: !!betaGrant.data.revoked_at } : null,
        sandbox: mode === "sandbox",
      };
      if (new URL(request.url).searchParams.get("invoice") !== "1") return reply(200, summary);
      if (subscription?.status === "canceled")
        return reply(409, { message: "Assinatura cancelada. Consulte suporte para reativação." });
      if (subscription?.provider_id && subscription.provider_environment !== mode)
        return reply(409, { message: "Assinatura de outro ambiente financeiro. Contate o suporte para regularização." });
      if (!subscription?.provider_id) return reply(200, {
        invoice: null, message: "Ainda não existe cobrança recorrente vinculada a esta loja.",
      });
      // Read-only renewal: the subscription itself creates monthly charges.
      const all: RemoteInvoice[] = [];
      for (let offset = 0; offset < 500; offset += 100) {
        const page = await asaas<{ data: RemoteInvoice[]; hasMore?: boolean }>(
          `/subscriptions/${encodeURIComponent(subscription.provider_id)}/payments?limit=100&offset=${offset}`,
        );
        if (!Array.isArray(page.data) || (page.hasMore && page.data.length === 0))
          throw new Error("Asaas retornou uma lista incompleta.");
        if (page.data.some(item => item.subscription && item.subscription !== subscription.provider_id))
          throw new Error("Cobrança de outra assinatura.");
        all.push(...page.data);
        if (!page.hasMore) {
          const payment = findRenewalInvoice(all);
          if (!payment) return reply(200, {
            invoice: null, message: "Nenhuma mensalidade em aberto. A próxima cobrança será gerada pelo Asaas.",
          });
          const invoice = safeAsaasInvoiceUrl(payment.invoiceUrl, mode);
          if (!invoice) return reply(503, { message: "O link da cobrança ainda não está disponível. Consulte novamente." });
          return reply(200, { invoice, dueOn: payment.dueDate, message: mode === "sandbox" ? "Mensalidade de teste disponível no Asaas Sandbox." : "Mensalidade disponível para pagamento no Asaas." });
        }
      }
      return reply(503, { message: "Não foi possível verificar todas as mensalidades. Tente novamente." });
    } catch {
      return reply(503, { message: "Não foi possível consultar sua assinatura agora." });
    }
  } } },
});
