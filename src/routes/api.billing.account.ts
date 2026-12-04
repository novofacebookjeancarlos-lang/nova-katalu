import { blingSyncJob } from "../features/erp-export/bling-sync.server";
import {expectedPixCents} from "../features/platform-subscription/personalized-pricing/paid-upgrade.server";
import { unifiedPlanSummary } from "../features/platform-subscription/personalized-pricing/unified-plan.server";
import {publicDb} from "../lib/supabase";
import { createFileRoute } from "@tanstack/react-router";
import { personalizedQuoteResponse } from "../features/platform-subscription/personalized-pricing/quote.server";
import {accessToken,blingAccount,blingCallback} from "../features/erp-export/bling-api.server";
import {accountantAccount,accountantDownload,accountantJob} from "../features/erp-export/accountant.server";
import {erpExport} from "../features/erp-export/export-api.server";
import {googleFeedAccount,googleFeedJob} from "../features/google-feed/feed-api.server";
import { domainAccount } from "../features/custom-domain/domain-api.server";
import { upgradeOverview, upgradeAction } from "../features/platform-subscription/upgrade-api.server";
import { adminDb, asaas, asaasEnvironment } from "../lib/asaas.server";
import { amountForSalesMode } from "../features/platform-subscription/pricing.server";
import { assertBillingEnvironment } from "../features/platform-subscription/billing-environment.server";
import {
  findRenewalInvoice, type BillingOverview,
  type PlanOption, type RemoteInvoice,
} from "../features/platform-subscription/plan-account";

import { loadPixPayment } from "../features/platform-subscription/pix-payment.server";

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
  server: { handlers: { POST: ({ request }) => {const p=new URL(request.url).searchParams;return p.get("bling_sync_job")==="1"?blingSyncJob(request,accessToken):p.get("bling")==="1"?blingAccount(request):p.get("accountant_job")==="1"?accountantJob(request):p.get("accountant")==="1"?accountantAccount(request):p.get("erp_export")==="1"?erpExport(request):p.get("google_feed_job")==="1"?googleFeedJob(request):p.get("google_feed")==="1"?googleFeedAccount(request):p.get("domain")==="1"?domainAccount(request):upgradeAction(request);}, GET: async ({ request }) => {
    if (new URL(request.url).searchParams.get("bling_callback")==="1") return blingCallback(request);
    if (new URL(request.url).searchParams.get("bling")==="1") return blingAccount(request);
    if (new URL(request.url).searchParams.has("accountant_report")) return accountantDownload(request);
    if (new URL(request.url).searchParams.get("accountant")==="1") return accountantAccount(request);
    if (new URL(request.url).searchParams.get("google_feed")==="1") return googleFeedAccount(request);
    if (new URL(request.url).searchParams.get("domain") === "1") return domainAccount(request);
    if (new URL(request.url).searchParams.get("upgrades") === "1") return upgradeOverview(request);
    if (new URL(request.url).searchParams.has("personalizedQuote")) return personalizedQuoteResponse(request,process.env.ENABLE_PERSONALIZED_PLAN_QUOTE==="true");
    if (new URL(request.url).searchParams.get("plans") === "1") {
      try{const {data,error}=await adminDb().from("personalized_trial_campaign").select("enabled").eq("singleton",true).single();if(error)throw error;return reply(200,{plans:plans(),personalized:true,trialAvailable:!!data?.enabled});}catch{return reply(503,{message:"Planos indisponíveis."});}
    }
    const token = request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];
    if (!token) return reply(401, { message: "Entre na sua conta." });
    try {
      const db = adminDb();
      const mode = asaasEnvironment();
      await assertBillingEnvironment(db,mode);
      const { data: auth, error: authError } = await db.auth.getUser(token);
      if (authError || !auth.user) return reply(401, { message: "Sessão expirada. Entre novamente." });
      const scoped=publicDb(token);
      if(!scoped)return reply(503,{message:"Banco indisponível."});
      const guard=await scoped.rpc("control_account_allowed");
      if(guard.error)return reply(503,{message:"Não foi possível conferir a sessão."});
      if(guard.data!==true){const locked=await scoped.rpc("merchant_billing_locked");if(locked.error||locked.data!==true)return reply(403,{message:"Acesso bloqueado. Fale com o suporte."});}
      const { data: store, error: storeError } = await db.from("stores")
        .select("id,slug,sales_mode,onboarding_step").eq("owner_id", auth.user.id)
        .limit(1).maybeSingle();
      if (storeError) throw storeError;
      if (!store) return reply(200, {
        store: null, subscription: null, pendingCharge: null, charges: [], plans: plans(), sandbox: mode === "sandbox",
      } satisfies BillingOverview);
      const { data: subscription, error: subError } = await db.from("subscriptions")
        .select("id,status,paid_until,monthly_cents,provider_id,canceled_at,provider_environment")
        .eq("store_id", store.id).eq("kind","plan").maybeSingle();
      if (subError) throw subError;
      if (subscription && subscription.provider_environment !== mode &&
          (subscription.provider_id || subscription.paid_until || subscription.status !== "pending"))
        return reply(409, { message: "Assinatura de outro ambiente financeiro. Regularize pelo suporte." });
      const params = new URL(request.url).searchParams;
      const paymentId = params.get("payment");
      if (paymentId !== null) {
        if (!/^pay_[a-zA-Z0-9_]+$/.test(paymentId)) return reply(400, { message: "Cobrança inválida." });
        if (!subscription) return reply(200, { status: "pending" });
        const { data, error } = await db.from("billing_charges").select("status")
          .eq("store_id", store.id).eq("entitlement_id", subscription.id).eq("provider_payment_id", paymentId).maybeSingle();
        if (error) throw error;
        return reply(200, { status: data?.status ?? "pending" });
      }
      const [history, unpaid] = subscription ? await Promise.all([
        db.from("billing_charges").select("due_on,status,amount_cents")
          .eq("store_id", store.id).eq("entitlement_id", subscription.id).order("due_on", { ascending: false }).limit(12),
        db.from("billing_charges").select("due_on,status,amount_cents")
          .eq("store_id", store.id).eq("entitlement_id", subscription.id).in("status", ["pending","late"])
          .order("due_on", { ascending: true }).limit(1),
      ]) : [{ data: [], error: null }, { data: [], error: null }];
      if (history.error) throw history.error;
      if (unpaid.error) throw unpaid.error;
      const personalized=await unifiedPlanSummary(db,store.id,auth.user.created_at,store.onboarding_step>=6&&(!subscription||(subscription.status==="pending"&&!subscription.provider_id&&!subscription.paid_until)));
      const summary: BillingOverview = {
        personalized,
        store: { id: store.id, slug: store.slug, mode: store.sales_mode === "storefront" ? "storefront" : "catalog", onboardingStep: store.onboarding_step },
        subscription: subscription ? {
          status: subscription.status === "active" && !subscription.provider_id ? "suspended" : subscription.status,
          paidUntil: subscription.paid_until,
          monthlyCents: subscription.monthly_cents, hasProvider: !!subscription.provider_id,
          environmentMismatch: subscription.provider_environment !== mode &&
            !!(subscription.provider_id || subscription.paid_until || subscription.status !== "pending"),
        } : null,
        pendingCharge: unpaid.data?.[0] ? {
          dueOn: unpaid.data[0].due_on, status: unpaid.data[0].status,
          amountCents: unpaid.data[0].amount_cents,
        } : null,
        charges: (history.data ?? []).map(charge => ({
          dueOn: charge.due_on, status: charge.status, amountCents: charge.amount_cents,
        })),
        plans: plans(), sandbox: mode === "sandbox",
      };
      if (params.get("invoice") !== "1") return reply(200, summary);
      if (subscription?.status === "canceled")
        return reply(409, { message: "Assinatura cancelada. Consulte suporte para reativação." });
      if (!subscription?.provider_id) return reply(200, {
        pix: null, message: "Ainda não existe cobrança recorrente vinculada a esta loja.",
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
            pix: null, message: "Nenhuma mensalidade em aberto. A próxima cobrança será gerada pelo Asaas.",
          });
          return reply(200, { pix: await loadPixPayment(payment.id, subscription.provider_id, await expectedPixCents(db,store.id,subscription.id,payment.id,payment.dueDate)) });
        }
      }
      return reply(503, { message: "Não foi possível verificar todas as mensalidades. Tente novamente." });
    } catch {
      return reply(503, { message: "Não foi possível consultar sua assinatura agora." });
    }
  } } },
});
