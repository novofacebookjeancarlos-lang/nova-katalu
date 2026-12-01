import { createFileRoute } from "@tanstack/react-router";
import { ArrowRight, CircleCheck, CreditCard, ExternalLink, FileText, Info, ShieldCheck } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { RemoteSettingsShell } from "../components/remote-settings-shell";
import { browserDb } from "../lib/supabase";
import { brand } from "../lib/brand";
import "../styles/settings-forms.css";

export const Route = createFileRoute("/checkout")({ component: Checkout, ssr: false });

function Checkout() {
  const db = useMemo(browserDb, []);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);
  const [invoice, setInvoice] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!db || busy) return;
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setMessage("");
    setInvoice("");
    setError(false);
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
        body: JSON.stringify({ slug: form.get("slug"), customerId: form.get("customerId") }),
      });
      const payload = await response.json() as { invoice?: string; message?: string };
      if (!response.ok) {
        setError(true);
        setMessage(payload.message || "Não foi possível gerar a cobrança.");
        return;
      }
      if (payload.invoice?.startsWith("https://")) setInvoice(payload.invoice);
      setMessage(payload.message || "Cobrança preparada com sucesso.");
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
          <p>Identifique sua loja e o cliente fictício para continuar com o ambiente de teste.</p></div>
      </div>
      {db ? <form className="settings-form" onSubmit={submit} aria-busy={busy}>
        <label htmlFor="billing-store">Endereço da loja
          <input id="billing-store" name="slug" autoCapitalize="none" autoComplete="off"
            required pattern="[a-z0-9][a-z0-9-]{1,62}[a-z0-9]" placeholder="minha-loja" disabled={busy} />
        </label>
        <label htmlFor="billing-customer">Cliente de teste Asaas
          <input id="billing-customer" name="customerId" autoComplete="off"
            placeholder="cus_..." required disabled={busy} />
        </label>
        <button className="settings-primary" type="submit" disabled={busy}>
          {busy ? "Preparando cobrança…" : "Gerar ou recuperar cobrança"} <ArrowRight size={17} aria-hidden="true" />
        </button>
      </form> : <p role="alert">O banco de teste não está conectado. Verifique a configuração do ambiente.</p>}
      {message && <p className="settings-notice" data-error={error} role={error ? "alert" : "status"}>
        {!error && <CircleCheck size={18} aria-hidden="true" />}{message}</p>}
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
      <div className="settings-billing-step"><span>1</span><div><strong>Identificação da loja</strong><p>Informe o slug de uma loja pertencente à sua conta.</p></div></div>
      <div className="settings-billing-step"><span>2</span><div><strong>Geração da cobrança</strong><p>O sistema consulta o Asaas Sandbox por meio da integração existente.</p></div></div>
      <div className="settings-billing-step"><span><ShieldCheck size={18} aria-hidden="true" /></span><div><strong>Consulta segura</strong><p>A cobrança depende da autenticação e das verificações do servidor.</p></div></div>
    </section>
  </RemoteSettingsShell>;
}
