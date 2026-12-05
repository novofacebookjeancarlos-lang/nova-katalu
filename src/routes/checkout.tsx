import { cancellationLink } from "../features/legal/operator";
import { apiError, approvedMessage, UserError, userErrorMessage } from "../lib/user-errors";
import { billingMessages } from "../features/platform-subscription/billing-messages";
import { createFileRoute } from "@tanstack/react-router";
import { LoadingState } from "../ui/vitrina/dashboard";
import { AlertCircle, ArrowRight, Plus } from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { RemoteSettingsShell } from "../components/remote-settings-shell";
import { publicStoreDomain, resolveHost, normalizeStoreSlug, validStoreSlug } from "../lib/host-routing";
import { prepareCheckoutStore } from "../features/onboarding/prepare-for-checkout";
import { PublicPlans } from "../features/platform-subscription/public-plans";
import { browserDb } from "../lib/supabase";
import {
  canChoosePlan, subscriptionLabel,
  type BillingOverview, type PlanId,
} from "../features/platform-subscription/plan-account";
import type {BillingDetails} from "../features/platform-subscription/personalized-pricing/trial-confirmation";
import { UnifiedPlanOptions,type PlanAction } from "../features/platform-subscription/personalized-pricing/unified-plan-options";
import { calculatePlan,type PlanSelection } from "../features/platform-subscription/personalized-pricing/calculate-plan";
import { encodeSelection } from "../features/platform-subscription/personalized-pricing/selection";
import { CurrentPlan, AvailablePlans, BillingHistory } from "../features/platform-subscription/plan-sections";
import { BillingSignup, BillingFeedback } from "../features/platform-subscription/billing-signup";
import { PixCheckout } from "../features/platform-subscription/pix-checkout";
import type { PixPayment } from "../features/platform-subscription/pix-payment";
import "../styles/merchant-plan.css";
import "../styles/merchant-pix.css";

export const Route = createFileRoute("/checkout")({ component: CheckoutRoute, ssr: false });

function CheckoutRoute() {
  const domain = import.meta.env.VITE_USELINK_BASE_DOMAIN?.trim() || publicStoreDomain;
  return resolveHost(window.location.hostname, domain).kind === "checkout"
    ? <PublicPlans domain={domain} />
    : <MerchantPlan />;
}

function MerchantPlan() {
  const db = useMemo(browserDb, []);
  const [overview, setOverview] = useState<BillingOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [changing, setChanging] = useState(false);
  const [billingName, setBillingName] = useState("");
  const [brandName, setBrandName] = useState("");
  const [brandBusy, setBrandBusy] = useState(false);
  const [preferredMode, setPreferredMode] = useState<PlanId | undefined>();
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);
  const [pix, setPix] = useState<PixPayment | null>(null);

  const authorized = useCallback(async (url: string, init?: RequestInit) => {
    if (!db) throw new UserError("Não foi possível acessar sua conta. Tente novamente em instantes.");
    const { data: auth } = await db.auth.getSession();
    if (!auth.session) throw new UserError("Entre na sua conta para ver seu plano.");
    return fetch(url, { ...init, headers: {
      Authorization: `Bearer ${auth.session.access_token}`,
      ...(init?.headers ?? {}),
    } });
  }, [db]);

  const reload = useCallback(async (silent = false) => {
    try {
      const response = await authorized("/api/billing/account");
      const payload = await response.json() as BillingOverview & { message?: string };
      if (!response.ok) throw apiError(response.status, payload.message, billingMessages, "Não foi possível consultar sua assinatura. Tente novamente.");
      setOverview(payload);
      if (!silent) { setMessage(""); setError(false); }
      return payload;
    } catch (cause) {
      if (!silent) {
        setError(true);
        setMessage(userErrorMessage(cause, "Não foi possível consultar seu plano. Tente novamente."));
      }
      return null;
    } finally { if (!silent) setLoading(false); }
  }, [authorized]);

  useEffect(() => {
    void reload();
    if (db) void db.auth.getSession().then(({ data }) => {
      setBillingName(String(data.session?.user.user_metadata?.full_name ?? ""));
      const mode=data.session?.user.user_metadata?.signup_plan;
      if(mode==="catalog"||mode==="storefront")setPreferredMode(mode);
    });
  }, [db, reload]);

  useEffect(() => {
    if (!pix) return;
    const paymentId = pix.id;
    let disposed = false;
    let timeout: number;
    async function checkPayment() {
      try {
        const response = await authorized(`/api/billing/account?payment=${encodeURIComponent(paymentId)}`);
        const result = response.ok ? await response.json() : null;
        if (disposed) return;
        if (result?.status === "paid") {
          setPix(null);
          setMessage("Pagamento confirmado! A mensalidade já consta na sua assinatura.");
          void reload(true);
          return;
        }
        if (result?.status === "canceled" || result?.status === "reversed") {
          setPix(null);
          setError(true);
          setMessage("Esta cobrança foi cancelada ou estornada. Consulte sua assinatura.");
          void reload(true);
          return;
        }
      } catch { /* The next check can recover from a temporary network failure. */ }
      if (!disposed) timeout = window.setTimeout(checkPayment, 5000);
    }
    void checkPayment();
    return () => { disposed = true; window.clearTimeout(timeout); };
  }, [pix, authorized, reload]);

  async function prepareBrand(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (!db || brandBusy || loading || !overview) return;
    setBrandBusy(true); setError(false); setMessage("");
    try {
      const { data: { session } } = await db.auth.getSession();
      if (!session) throw new UserError("Entre na sua conta para continuar a contratação.");
      await prepareCheckoutStore(db, session.user.id, brandName || overview.store?.slug || "", preferredMode);
      const updated = await reload(true);
      if (!updated?.store || updated.store.onboardingStep < 6)
        throw new UserError("A preparação ainda não foi confirmada. Atualize a página e tente novamente.");
      setMessage("Sua marca está reservada. Escolha os limites e conclua sua contratação.");
    } catch (cause) {
      setError(true);
      setMessage(userErrorMessage(cause, "Não foi possível preparar o cadastro. Tente novamente."));
    } finally { setBrandBusy(false); }
  }

  async function choosePlan(id: PlanId) {
    if (!db || !overview || !canChoosePlan(overview) || changing ||
        !overview.plans.find(plan => plan.id === id)?.available) return;
    setChanging(true);
    setPix(null);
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

  async function regularizeExistingStore() {
    if (!db || !overview?.store || busy) return;
    setBusy(true); setError(false); setMessage("");
    try {
      const { error: rpcError } = await db.rpc("prepare_unlinked_store_for_payment", {
        shop: overview.store.id,
      });
      if (rpcError) throw rpcError;
      setMessage("Cadastro regularizado. Agora você pode emitir sua primeira mensalidade real.");
      await reload(true);
    } catch {
      setError(true);
      setMessage("Não foi possível regularizar esta assinatura. Se já há cobrança, solicite conciliação ao suporte.");
    } finally {
      setBusy(false);
    }
  }

  async function loadInvoice() {
    if (busy) return;
    setBusy(true);
    setPix(null);
    setError(false);
    setMessage("");
    try {
      const response = await authorized("/api/billing/account?invoice=1");
      const payload = await response.json() as { pix?: PixPayment; message?: string };
      if (!response.ok) throw apiError(response.status, payload.message, billingMessages, "Não foi possível consultar a mensalidade. Tente novamente.");
      setPix(payload.pix ?? null);
      setMessage(payload.pix ? "" : approvedMessage(billingMessages, payload.message) ?? "Nenhuma mensalidade em aberto.");
    } catch (cause) {
      setError(true);
      setMessage(userErrorMessage(cause, "Não foi possível consultar a mensalidade. Tente novamente."));
    } finally { setBusy(false); }
  }

  async function startBilling(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!overview?.store || busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true); setError(false); setMessage(""); setPix(null);
    try {
      const response = await authorized("/api/billing/start", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slug: overview.store.slug, billingName: form.get("billingName"), cpfCnpj: form.get("cpfCnpj"),
        }),
      });
      const payload = await response.json() as { pix?: PixPayment; message?: string };
      if (!response.ok) throw apiError(response.status, payload.message, billingMessages, "Não foi possível confirmar a cobrança. Consulte sua mensalidade antes de tentar pagar novamente.");
      setPix(payload.pix ?? null);
      setMessage(payload.pix ? "" : approvedMessage(billingMessages, payload.message) ?? "Consulte a mensalidade para verificar a cobrança.");
      await reload(true);
    } catch (cause) {
      setError(true);
      setMessage(userErrorMessage(cause, "Não foi possível abrir o pagamento. Consulte a mensalidade antes de tentar novamente."));
      await reload(true);
    } finally { setBusy(false); }
  }

  async function confirmTrial(selection:PlanSelection,action:PlanAction,details?:BillingDetails){
    if(!overview?.store||busy)return false;
    setBusy(true);setError(false);setMessage("");
    try{const quote=calculatePlan(selection),res=await authorized("/api/billing/start",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({slug:overview.store.slug,action,selection:encodeSelection(selection),priceVersion:quote.priceTableVersion,expectedTotalCents:quote.total,confirmed:true,...details})});
      if(!res.ok){const payload=await res.json().catch(()=>null);throw apiError(res.status,payload?.message,billingMessages,"Não foi possível confirmar a escolha.");}const fresh=await reload(true);if(action==="startTrial"||action==="resumeTrial"){if(!fresh?.personalized?.trial?.active)throw new UserError("A ativação ainda está em conciliação. Confira seu plano.");window.location.replace("/painel");return true;}setMessage(action==="upgradePaid"?"Upgrade programado para a próxima mensalidade.":action==="upgradeTrial"?"Upgrade confirmado.":"Plano selecionado. Continue para pagamento.");return true;
    }catch(cause){setError(true);setMessage(userErrorMessage(cause,"Não foi possível confirmar a escolha. Confira sua assinatura e tente novamente."));await reload(true);return false;}finally{setBusy(false);}
  }
  const unified=!!overview?.personalized;
  const selected = overview?.plans.find(plan => plan.id === overview.store?.mode);
  const canStart = !!overview?.store && overview.store.onboardingStep >= 6 &&
    (overview.personalized?.terms ? !overview.subscription?.hasProvider && !overview.personalized.trial && overview.personalized.accessState!=="support_locked" : !overview.personalized?.canSelect && !!selected?.available && canChoosePlan(overview)) && !overview.personalized?.trialAvailable;
  return <RemoteSettingsShell title="Meu plano"
    subtitle="Consulte sua assinatura, as mensalidades e as opções disponíveis para sua loja.">
    <div className="my-plan-page">
      {overview?.sandbox && <p className="my-plan-sandbox"><AlertCircle size={17} aria-hidden="true" />
        Ambiente de homologação · Os pagamentos exibidos usam o Asaas Sandbox.</p>}
      {!db ? <p role="alert">Conexão da conta indisponível neste ambiente.</p> :
        loading ? <LoadingState label="Carregando as informações do seu plano"/> :
        overview ? <>
          {pix && <PixCheckout key={pix.id + pix.expirationDate} payment={pix} planName={selected?.title}
            busy={busy} onRefresh={() => void loadInvoice()} onClose={() => setPix(null)} />}
          <BillingFeedback message={message} error={error} />
          {overview.store?.onboardingStep === 6 && (subscriptionLabel(overview.subscription) === "Ativo"||overview.personalized?.trial?.active) &&
            <section className="my-plan-activation" aria-labelledby="billing-next-step">
              <div className="my-plan-section-heading">
                <div><h2 id="billing-next-step">Sua assinatura está ativa</h2>
                  <p>Configure sua loja no seu ritmo, cadastre produtos e publique quando estiver pronta.</p></div>
              </div>
              <div className="my-plan-form-actions">
                <a href="/painel?secao=configurar-loja" className="my-plan-primary">
                  Configurar minha loja <ArrowRight size={17} aria-hidden="true" />
                </a>
                <a href={"/painel?secao=produtos&novo=true"} className="my-plan-secondary">
                  <Plus size={17} aria-hidden="true" /> Criar produto
                </a>
              </div>
            </section>}
          {overview.store ? <CurrentPlan overview={overview} busy={busy} onInvoice={() => void loadInvoice()} /> :
            <section className="my-plan-empty-state my-plan-brand-step" aria-labelledby="brand-step-title">
              <p className="my-plan-eyebrow">Contratação · etapa 1 de 2</p>
              <h2 id="brand-step-title">Como vai se chamar sua loja?</h2>
              <p>Precisamos apenas do nome para reservar o endereço. Layout, banner, produtos e entrega ficam para depois da contratação.</p>
              <form className="my-plan-brand-form" onSubmit={event=>void prepareBrand(event)}>
                <label htmlFor="checkout-brand">Nome da marca
                  <input id="checkout-brand" name="brandName" type="text" autoComplete="organization" maxLength={100}
                    required minLength={3} disabled={brandBusy} value={brandName}
                    onChange={event=>setBrandName(event.target.value)} placeholder="Ex.: Ateliê Aurora" />
                </label>
                {brandName.trim() && <p className="my-plan-brand-preview" role="status">
                  Endereço previsto: <strong>{normalizeStoreSlug(brandName) || "sua-marca"}.{publicStoreDomain}</strong>
                </p>}
                <button type="submit" className="my-plan-primary"
                  disabled={brandBusy || brandName.trim().length < 3 || !validStoreSlug(normalizeStoreSlug(brandName))}>
                  {brandBusy ? "Preparando…" : "Continuar para contratação"} <ArrowRight size={17} aria-hidden="true"/>
                </button>
              </form>
            </section>}
          {unified?<UnifiedPlanOptions overview={overview} busy={busy} billingName={billingName} onConfirm={confirmTrial}/>:<AvailablePlans overview={overview} changing={changing} onChoose={id => void choosePlan(id)} />}
          {!!overview.store && overview.store.onboardingStep < 6 && <section className="my-plan-guidance" aria-label="Preparação do contrato">
            <h2>Contrate antes de configurar sua vitrine</h2>
            <p>Suas informações anteriores foram preservadas. Agora você pode contratar sem escolher layout ou cadastrar produtos.</p>
            <button type="button" className="my-plan-primary" disabled={brandBusy}
              onClick={()=>void prepareBrand()}>{brandBusy ? "Preparando…" : "Continuar contratação"}</button>
          </section>}
          {!!overview.store && overview.store.onboardingStep >= 6 &&
            !overview.personalized?.terms && overview.sandbox === false && overview.subscription &&
            !overview.subscription.hasProvider &&
            (overview.subscription.status === "active" || overview.subscription.status === "suspended") &&
            <section className="my-plan-guidance">
              <h2>Regularizar cadastro para pagamento real</h2>
              <p>Seu cadastro anterior não possui uma mensalidade vinculada ao Asaas.
                Os produtos serão preservados; não haverá acesso liberado até o pagamento ser confirmado.</p>
              <button type="button" disabled={busy} onClick={() => void regularizeExistingStore()}>
                {busy ? "Conferindo…" : "Regularizar e contratar"}
              </button>
            </section>}
          {canStart && !pix && <BillingSignup name={billingName} onName={setBillingName}
            busy={busy} sandbox={overview.sandbox} onSubmit={event => void startBilling(event)} />}
          <BillingHistory overview={overview} />
        </> : <div className="my-plan-error" role="alert"><p>{message || "Não foi possível carregar o plano."}</p>
          <button type="button" onClick={() => void reload()}>Tentar novamente</button></div>}
      <section className="my-plan-guidance">
        <h2>Atendimento da assinatura</h2>
        <p><a href={cancellationLink}>Solicitar cancelamento ou reembolso</a> · <a href="/termos">Termos de Uso</a> · <a href="/privacidade">Privacidade</a></p>
      </section>
    </div>
  </RemoteSettingsShell>;
}
