import { accountContext } from "./billing-durable-queue.server.ts";
import {expectedPixCents} from "./personalized-pricing/paid-upgrade.server";
import { unifiedPlanSummary } from "./personalized-pricing/unified-plan.server";
import {publicDb} from "../../lib/supabase";
import { adminDb, asaasEnvironment } from "../../lib/asaas.server";
import { amountForSalesMode } from "./pricing.server";
import { assertBillingEnvironment, assertCanonicalLifecycle } from "./billing-environment.server";
import {
  findRenewalInvoice, type BillingOverview,
  type PlanOption,
} from "./plan-account";

import { listSubscriptionInvoices } from "./subscription-invoices.server.ts";
import { loadPixPayment } from "./pix-payment.server";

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


export async function publicBillingPlans() {
  try {
    const {data,error}=await adminDb().from("personalized_trial_campaign").select("enabled").eq("singleton",true).single();
    if(error) throw error;
    return reply(200,{plans:plans(),personalized:true,trialAvailable:!!data?.enabled});
  } catch { return reply(503,{message:"Planos indisponíveis."}); }
}

export async function readBillingAccount(request: Request) {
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
      if(new URL(request.url).searchParams.get("canonical")==="1"){
        await assertCanonicalLifecycle(db);
        const account=await accountContext(db,mode,false);
        const {data,error}=await db.rpc("billing_merchant_snapshot",{p_store:store.id,p_actor:auth.user.id,p_environment:mode,p_account:account});
        if(error)return reply(503,{message:"Financeiro em conciliação."});
        return reply(200,{store:{id:store.id,slug:store.slug},finance:data});
      }
      const { data: subscription, error: subError } = await db.from("subscriptions")
        .select("id,status,paid_until,monthly_cents,provider_id,customer_ref,canceled_at,provider_environment")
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
      if(params.get("invoice")==="1") {
      if (subscription?.status === "canceled")
        return reply(409, { message: "Assinatura cancelada. Consulte suporte para reativação." });
      if (!subscription?.provider_id) return reply(200, {
        pix: null, message: "Ainda não existe cobrança recorrente vinculada a esta loja.",
      });
      const payment = findRenewalInvoice(await listSubscriptionInvoices(subscription.provider_id, subscription.customer_ref));
      if (!payment) return reply(200, { pix: null, message: "Nenhuma mensalidade em aberto. A próxima cobrança será gerada pelo Asaas." });
      return reply(200, { pix: await loadPixPayment(payment.id, subscription.provider_id, await expectedPixCents(db,store.id,subscription.id,payment.id,payment.dueDate)) });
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
      return reply(200, summary);
    } catch {
      return reply(503, { message: "Não foi possível consultar sua assinatura agora." });
    }
}
