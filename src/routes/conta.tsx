import "../components/remote-ui.css";
import { BrandLink } from "../components/brand-link";
import { createFileRoute } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { useSession } from "../lib/session";

export const Route = createFileRoute("/conta")({ component: Account, ssr: false });

function Account() {
  const { db, session } = useSession();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!db || !session) return;
    setBusy(true);
    setMessage("");
    try {
      const email = String(new FormData(event.currentTarget).get("email")).trim();
      const { error } = await db.auth.updateUser({ email }, { emailRedirectTo: `${window.location.origin}/conta` });
      if (error) throw error;
      setMessage("Confira a confirmação da alteração no e-mail.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Não foi possível atualizar.");
    } finally { setBusy(false); }
  }

  return <main className="vr-account">
    <div className="vr-page vr-settings-page">
      <header className="vr-page-header">
        <div><BrandLink /><h1>Minha conta</h1><p>Gerencie suas informações e o acesso à plataforma.</p></div>
        <a href="/painel">Voltar ao painel</a>
      </header>
      <div className="vr-settings-grid">
        <nav className="vr-settings-side" aria-label="Configurações da conta">
          <a href="#dados" aria-current="page">Informações de acesso</a>
          <a href="#seguranca">Segurança</a>
          <a href="/checkout">Plano e assinatura</a>
        </nav>
        <div className="vr-settings-content">
          <section className="card" id="dados">
            <h2>Informações de acesso</h2>
            {session ? <>
              <p className="vr-help">E-mail atual: <strong>{session.user.email}</strong></p>
              <form onSubmit={submit}>
                <label>Novo endereço de e-mail<input required type="email" name="email" autoComplete="email" placeholder="novo@email.com" /></label>
                <button disabled={busy}>{busy ? "Salvando…" : "Solicitar alteração"}</button>
              </form>
              {message && <p className="vr-auth-alert" role="status">{message}</p>}
            </> : <p><a href="/acesso">Entre para acessar sua conta</a></p>}
          </section>
          <section className="card" id="seguranca">
            <h2>Segurança</h2>
            <p className="vr-help">Se precisar atualizar a senha, enviaremos um link para o e-mail cadastrado.</p>
            <a className="vr-text-link" href="/acesso?modo=recuperar">Redefinir senha por e-mail</a>
          </section>
        </div>
      </div>
    </div>
  </main>;
}
