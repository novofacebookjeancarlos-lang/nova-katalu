import { RemoteSettingsShell } from "../components/remote-settings-shell";
import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState, type FormEvent } from "react";
import { browserDb } from "../lib/supabase";
export const Route = createFileRoute("/checkout")({ component: Checkout, ssr: false });
function Checkout() {
  const db = useMemo(browserDb, []);
  const [message, setMessage] = useState("");
  const [invoice, setInvoice] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!db) return;
    setBusy(true);
    try {
      const form = new FormData(e.currentTarget);
      const { data } = await db.auth.getSession();
      if (!data.session) { setMessage("Entre no painel e volte para contratar."); return; }
      const response = await fetch("/api/billing/start", { method: "POST", headers: { Authorization: `Bearer ${data.session.access_token}`, "Content-Type": "application/json" }, body: JSON.stringify({ slug: form.get("slug"), customerId: form.get("customerId") }) });
      const payload = await response.json();
      if (response.ok && payload.invoice) setInvoice(payload.invoice);
      setMessage(payload.message);
    } catch { setMessage("Falha ao consultar checkout. Tente novamente."); }
    finally { setBusy(false); }
  }
  return <RemoteSettingsShell title="Assinatura" subtitle="Gerencie a assinatura da sua loja na Vitrina."><p>Ambiente de teste Asaas. Use apenas dados fictícios.</p>
    {db ? <form className="card" onSubmit={submit}>
      <label>Endereço da loja <input name="slug" required pattern="[a-z0-9][a-z0-9-]{1,62}[a-z0-9]" /></label>
      <label>Cliente de teste Asaas <input name="customerId" placeholder="cus_…" required /></label><button disabled={busy}>Gerar ou recuperar cobrança</button>
    </form> : <p>O banco de teste ainda precisa ser conectado.</p>}
    <p role="status">{message}</p>{invoice && <a href={invoice}>Abrir cobrança de teste</a>} <a href="/painel">Ir ao painel</a></RemoteSettingsShell>;
}
