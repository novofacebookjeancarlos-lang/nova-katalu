import { createFileRoute } from "@tanstack/react-router";
import { ArrowRight, CircleCheck, CreditCard, ExternalLink, FileText, Info, ShieldCheck } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { RemoteSettingsShell } from "../components/remote-settings-shell";
import { browserDb } from "../lib/supabase";
import { brand } from "../lib/brand";
import { BillingActivation } from "../features/platform-subscription/billing-activation";
import "../styles/settings-forms.css";

export const Route = createFileRoute("/checkout")({ component: Checkout, ssr: false });

function Checkout() {
  const db = useMemo(browserDb, []);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);
  const [invoice, setInvoice] = useState("");
  const [busy, setBusy] = useState(false);
  const [monitorPayment, setMonitorPayment] = useState(false);
  const [slug, setSlug] = useState("");
  const [salesMode, setSalesMode] = useState<"catalog" | "storefront" | null>(null);
  const [billingName, setBillingName] = useState("");

  useEffect(() => {
    if (!db) return;
    let current = true;
    void (async () => {
      const { data: auth } = await db.auth.getSession();
      const user = auth.session?.user;
      if (!user || !current) return;
      setBillingName(String(user.user_metadata?.full_name ?? ""));
      const { data: store } = await db.from("stores").select("slug,sales_mode")
        .eq("owner_id", user.id).limit(1).maybeSingle();
      if (current && store?.slug) {
        setSlug(store.slug);
        setSalesMode(store.sales_mode === "storefront" ? "storefront" : "catalog");
      }
    })();
    return () => { current = false; };
  }, [db]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!db || busy) return;
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setMessage("");
    setInvoice("");
    setError(false);
    setMonitorPayment(false);
    try {
      const { data } = await db.auth.getSession();
      if (!data.session) {
        setError(true);
        setMessage("Acesse sua conta e retorne para contratar.");
        return;
      }
      const response = await fetch("/api/billing/start", {
        method: "POST",
        headers: { Authorization: `Bearer ${data.session.access_token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ slug, billingName: form.get("billingName"), cpfCnpj: form.get("cpfCnpj") }),
      });
      const payload = await response.json() as { invoice?: string; message?: string };
      if (!response.ok) {
        setError(true);
        setMessage(payload.message || "Não foi possível gerar a cobrança.");
        return;
      }
      if (payload.invoice?.startsWith("https://")) setInvoice(payload.invoice);
      setMessage(payload.message || "Cobrança preparada com sucesso.");
      setMonitorPayment(true);
    } catch {
      setError(true);
      setMessage("Falha ao consultar checkout. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  return <RemoteSettingsShell title="Assinatura" subtitle={`Acompanhe e gerencie a cobrança da sua loja na ${brand.name}.`}>
    <div className="settings-test-warning" role="note">
      <Info size={20} aria-hidden="true" />
      <div><strong>Ambiente de teste</strong>Esta integração utiliza o Asaas Sandbox. Preencha apenas dados fictícios; nenhuma cobrança real será realizada por esta tela.</div>
    </div>
    <section className="settings-panel" aria-labelledby="billing-start-title">
      <div className="settings-panel-head">
        <span className="settings-panel-icon"><CreditCard size={21} aria-hidden="true" /></span>
        <div><h2 id="billing-start-title">Gerar ou recuperar cobrança</h2>
          <p>Seus dados de faturamento serão usados para criar ou recuperar o pagador no Asaas Sandbox, sem cadastro manual no provedor.</p></div>
      </div>
      {db ? <form className="settings-form" onSubmit={submit} aria-busy={busy}>
        <label htmlFor="billing-store">Endereço da loja
          <input id="billing-store" name="slug" value={slug} autoComplete="off"
            readOnly required placeholder="Conclua o cadastro do catálogo" />
        </label>
        <label htmlFor="billing-name">Nome para faturamento
          <input id="billing-name" name="billingName" autoComplete="name" minLength={3} maxLength={120}
            required value={billingName} onChange={event => setBillingName(event.target.value)} disabled={busy} />
        </label>
        <label htmlFor="billing-document">CPF ou CNPJ fictício de teste
          <input id="billing-document" name="cpfCnpj" inputMode="numeric" autoComplete="off"
            minLength={11} maxLength={20} placeholder="Somente dados de teste" required disabled={busy} />
        </label>
        {!slug && <p role="status">Primeiro <a href="/onboarding">configure seu catálogo</a>.</p>}
        {salesMode === "storefront" && <p role="note">Modalidade selecionada: loja virtual.
          O checkout Mercado Pago e o frete Melhor Envio ainda não foram homologados;
          a contratação ficará bloqueada pelo servidor até a liberação oficial.</p>}
        <button className="settings-primary" type="submit" disabled={busy || !slug}>
          {busy ? "Preparando cobrança…" : "Gerar ou recuperar cobrança"} <ArrowRight size={17} aria-hidden="true" />
        </button>
      </form> : <p role="alert">O banco de teste não está conectado. Verifique a configuração do ambiente.</p>}
      {message && <p className="settings-notice" data-error={error} role={error ? "alert" : "status"}>
        {!error && <CircleCheck size={18} aria-hidden="true" />}{message}</p>}
      {db && <BillingActivation db={db} slug={slug} enabled={monitorPayment} />}
      {invoice && <div className="settings-billing-actions">
        <a className="settings-primary" href={invoice} target="_blank" rel="noopener noreferrer">
          Abrir cobrança de teste <ExternalLink size={17} aria-hidden="true" />
        </a>
      </div>}
    </section>
    <section className="settings-panel" aria-labelledby="billing-how-title">
      <div className="settings-panel-head">
        <span className="settings-panel-icon"><FileText size={21} aria-hidden="true" /></span>
        <div><h2 id="billing-how-title">Como funciona nesta versão</h2>
          <p>O fluxo de teste verifica o vínculo da loja com a cobrança no provedor.</p></div>
      </div>
      <div className="settings-billing-step"><span>1</span><div><strong>Identificação da loja</strong><p>A loja é identificada automaticamente pela sua conta; ninguém precisa informar um ID do Asaas.</p></div></div>
      <div className="settings-billing-step"><span>2</span><div><strong>Geração da cobrança</strong><p>O servidor localiza ou registra o pagador no Asaas Sandbox e cria uma assinatura vinculada a este catálogo.</p></div></div>
      <div className="settings-billing-step"><span><ShieldCheck size={18} aria-hidden="true" /></span><div><strong>Consulta segura</strong><p>A cobrança depende da autenticação e das verificações do servidor.</p></div></div>
    </section>
  </RemoteSettingsShell>;
}
