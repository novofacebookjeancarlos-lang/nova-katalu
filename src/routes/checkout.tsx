import { createFileRoute } from "@tanstack/react-router";
import { AlertCircle } from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { RemoteSettingsShell } from "../components/remote-settings-shell";
import { browserDb } from "../lib/supabase";
import {
  canChoosePlan, safeAsaasInvoiceUrl, subscriptionLabel,
  type BillingOverview, type PlanId,
} from "../features/platform-subscription/plan-account";
import { CurrentPlan, AvailablePlans, BillingHistory } from "../features/platform-subscription/plan-sections";
import { BillingSignup, BillingFeedback } from "../features/platform-subscription/billing-signup";
import "../styles/merchant-plan.css";

export const Route = createFileRoute("/checkout")({ component: MerchantPlan, ssr: false });

function MerchantPlan() {
  const db = useMemo(browserDb, []);
  const [overview, setOverview] = useState<BillingOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [changing, setChanging] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [billingName, setBillingName] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);
  const [invoice, setInvoice] = useState("");
  const [invitation, setInvitation] = useState("");

  const authorized = useCallback(async (url: string, init?: RequestInit) => {
    if (!db) throw new Error("Conexão da conta indisponível.");
    const { data: auth } = await db.auth.getSession();
    if (!auth.session) throw new Error("Entre na sua conta para ver seu plano.");
    return fetch(url, { ...init, headers: {
      Authorization: `Bearer ${auth.session.access_token}`,
      ...(init?.headers ?? {}),
    } });
  }, [db]);

  const reload = useCallback(async (silent = false) => {
    try {
      const response = await authorized("/api/billing/account");
      const payload = await response.json() as BillingOverview & { message?: string };
      if (!response.ok) throw new Error(payload.message || "Não foi possível consultar sua assinatura.");
      setOverview(payload);
      if (!silent) { setMessage(""); setError(false); }
      return payload;
    } catch (cause) {
      if (!silent) {
        setError(true);
        setMessage(cause instanceof Error ? cause.message : "Falha ao consultar o plano.");
      }
      return null;
    } finally { if (!silent) setLoading(false); }
  }, [authorized]);

  useEffect(() => {
    void reload();
    if (db) void db.auth.getSession().then(({ data }) => {
      setBillingName(String(data.session?.user.user_metadata?.full_name ?? ""));
    });
  }, [db, reload]);

  useEffect(() => {
    if (!waiting) return;
    if (subscriptionLabel(overview?.subscription ?? null) === "Ativo") {
      setWaiting(false);
      setMessage("Assinatura confirmada! Seu plano está ativo.");
      setError(false);
      return;
    }
    const timer = window.setInterval(() => void reload(true), 10_000);
    return () => window.clearInterval(timer);
  }, [waiting, overview, reload]);

  async function choosePlan(id: PlanId) {
    if (!db || !overview || !canChoosePlan(overview) || changing ||
        !overview.plans.find(plan => plan.id === id)?.available) return;
    setChanging(true);
    setInvoice("");
    try {
      const { error: rpcError } = await db.rpc("choose_store_sales_mode", {
        shop: overview.store!.id, mode: id,
      });
      if (rpcError) throw rpcError;
      await reload();
    } catch {
      setError(true);
      setMessage("Não foi possível escolher esse plano. Confira sua assinatura e tente novamente.");
    } finally { setChanging(false); }
  }

  async function redeemBeta(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!db || busy || !overview?.store) return;
    setBusy(true); setError(false); setMessage("");
    try {
      const { error: redeemError } = await db.rpc("redeem_beta_invite", { invitation_code: invitation.trim().toLowerCase() });
      if (redeemError) throw redeemError;
      await reload(true);
      window.location.assign("/painel");
    } catch (cause) {
      setError(true);
      setMessage(cause instanceof Error ? cause.message : "Não foi possível ativar seu convite.");
    } finally { setBusy(false); }
  }

  async function loadInvoice() {
    if (busy) return;
    setBusy(true);
    setInvoice("");
    setError(false);
    setMessage("");
    try {
      const response = await authorized("/api/billing/account?invoice=1");
      const payload = await response.json() as { invoice?: string | null; message?: string };
      if (!response.ok) throw new Error(payload.message || "Não foi possível consultar a mensalidade.");
      const safe = safeAsaasInvoiceUrl(payload.invoice, overview?.sandbox === false ? "production" : "sandbox");
      if (safe) setInvoice(safe);
      setMessage(payload.message || "Nenhuma mensalidade em aberto.");
    } catch (cause) {
      setError(true);
      setMessage(cause instanceof Error ? cause.message : "Consulta indisponível.");
    } finally { setBusy(false); }
  }

  async function startBilling(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!overview?.store || busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true); setError(false); setMessage(""); setInvoice("");
    try {
      const response = await authorized("/api/billing/start", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slug: overview.store.slug, billingName: form.get("billingName"), cpfCnpj: form.get("cpfCnpj"),
        }),
      });
      const payload = await response.json() as { invoice?: string; message?: string };
      if (!response.ok) throw new Error(payload.message || "Não foi possível iniciar a assinatura.");
      const safe = safeAsaasInvoiceUrl(payload.invoice, overview?.sandbox === false ? "production" : "sandbox");
      if (payload.invoice && !safe) throw new Error("O provedor não retornou um link seguro de pagamento.");
      setInvoice(safe ?? "");
      setMessage(payload.message || (overview.sandbox ? "Mensalidade de teste preparada." : "Mensalidade preparada no Asaas."));
      setWaiting(true);
      await reload(true);
    } catch (cause) {
      setError(true);
      setMessage(cause instanceof Error ? cause.message : "Pagamento temporariamente indisponível.");
    } finally { setBusy(false); }
  }

  const selected = overview?.plans.find(plan => plan.id === overview.store?.mode);
  const canStart = !!overview?.store && overview.store.onboardingStep >= 6 &&
    selected?.available && overview.store.mode === "catalog" &&
    (!overview.subscription || (overview.subscription.status === "pending" &&
      !overview.subscription.hasProvider && !overview.subscription.paidUntil));
  return <RemoteSettingsShell title="Meu plano"
    subtitle="Consulte sua assinatura, as mensalidades e as opções disponíveis para sua loja.">
    <div className="my-plan-page">
      {overview?.sandbox === true && <p className="my-plan-sandbox"><AlertCircle size={17} aria-hidden="true" />
        Ambiente de homologação · Os pagamentos exibidos usam o Asaas Sandbox.</p>}
      {overview?.sandbox === false && <p className="my-plan-guidance">
        Assinatura comercial · O pagamento será processado pelo Asaas.</p>}
      {!db ? <p role="alert">Conexão da conta indisponível neste ambiente.</p> :
        loading ? <p role="status" className="my-plan-loading">Carregando as informações do seu plano…</p> :
        overview ? <>
          {overview.store ? <CurrentPlan overview={overview} busy={busy} onInvoice={() => void loadInvoice()} /> :
            <section className="my-plan-empty-state"><h2>Comece pelo seu catálogo</h2>
              <p>Configure sua primeira loja antes de contratar um plano.</p>
              <a href="/onboarding" className="my-plan-primary">Criar meu catálogo</a></section>}
          <AvailablePlans overview={overview} changing={changing} onChoose={id => void choosePlan(id)} />
          {overview.beta?.active && <p className="my-plan-guidance" role="status">
            Seu beta gratuito está ativo até {new Date(overview.beta.validUntil).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}.
            A vitrine será desativada ao vencer, sem apagar seus produtos.
          </p>}
          {overview.store?.mode === "catalog" && overview.store.onboardingStep >= 6 && !overview.beta?.active &&
            overview.subscription?.status !== "active" && <form className="my-plan-current" onSubmit={event => void redeemBeta(event)}>
              <h2>Ativar teste gratuito por convite</h2>
              <p>Recebeu um código para o beta fechado? Informe-o aqui. Não há cobrança.</p>
              <label htmlFor="beta-invite">Código do convite</label>
              <input id="beta-invite" value={invitation} onChange={event => setInvitation(event.target.value)} required
                maxLength={80} autoComplete="off" placeholder="Cole o código recebido" />
              <button type="submit" className="my-plan-primary" disabled={busy || !invitation.trim()}>
                {busy ? "Validando convite…" : "Ativar meus sete dias grátis"}
              </button>
            </form>}
          {!!overview.store && overview.store.onboardingStep < 6 && <p className="my-plan-guidance">
            Finalize a configuração básica para contratar. <a href="/painel">Continuar configuração</a>
          </p>}
          {canStart && <BillingSignup name={billingName} onName={setBillingName}
            busy={busy} sandbox={overview.sandbox} onSubmit={event => void startBilling(event)} />}
          <BillingFeedback message={message} error={error} invoice={invoice} waiting={waiting} sandbox={overview.sandbox} />
          <BillingHistory overview={overview} />
        </> : <div className="my-plan-error" role="alert"><p>{message || "Não foi possível carregar o plano."}</p>
          <button type="button" onClick={() => void reload()}>Tentar novamente</button></div>}
    </div>
  </RemoteSettingsShell>;
}
