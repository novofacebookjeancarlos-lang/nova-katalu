import "../components/remote-ui.css";
import { BrandLink } from "../components/brand-link";
import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState, type FormEvent } from "react";
import { browserDb } from "../lib/supabase";

export const Route = createFileRoute("/checkout")({ component: Checkout, ssr: false });

function Checkout() {
  const db = useMemo(browserDb, []);
  const [message, setMessage] = useState("");
  const [invoice, setInvoice] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!db) return;
    setBusy(true);
    try {
      const form = new FormData(event.currentTarget);
      const { data } = await db.auth.getSession();
      if (!data.session) { setMessage("Entre no painel e volte para contratar."); return; }
      const response = await fetch("/api/billing/start", {
        method: "POST",
        headers: { Authorization: `Bearer ${data.session.access_token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ slug: form.get("slug"), customerId: form.get("customerId") }),
      });
      const payload = await response.json();
      if (response.ok && payload.invoice) setInvoice(payload.invoice);
      setMessage(payload.message);
    } catch { setMessage("Falha ao consultar checkout. Tente novamente."); }
    finally { setBusy(false); }
  }

  return <main className="vr-account">
    <div className="vr-page vr-billing-page">
      <header className="vr-page-header">
        <div><BrandLink /><h1>Plano e assinatura</h1><p>Gerencie a assinatura da sua loja.</p></div>
        <a href="/painel">Voltar ao painel</a>
      </header>
      <div className="vr-billing-content">
        <section className="card">
          <div className="vr-section-heading"><div><h2>Assinatura mensal</h2><p>Ambiente de teste Asaas. Utilize somente dados fictícios.</p></div></div>
          {db ? <form onSubmit={submit} className="vr-billing-form">
            <label>Endereço da loja<input name="slug" required pattern="[a-z0-9][a-z0-9-]{1,62}[a-z0-9]" placeholder="minha-loja" /></label>
            <label>Cliente de teste Asaas<input name="customerId" placeholder="cus_…" required /></label>
            <button disabled={busy}>{busy ? "Consultando…" : "Gerar ou recuperar cobrança"}</button>
          </form> : <p>O banco de teste ainda precisa ser conectado.</p>}
          {message && <p className="vr-auth-alert" role="status">{message}</p>}
          {invoice && <a className="vr-text-link" href={invoice}>Abrir cobrança de teste</a>}
        </section>
        <aside className="card"><h2>Sobre sua assinatura</h2><p className="vr-help">A assinatura permite gerenciar o catálogo e acompanhar sua loja em um único painel.</p></aside>
      </div>
    </div>
  </main>;
}
