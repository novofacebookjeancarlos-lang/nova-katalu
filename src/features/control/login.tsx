import { useState, type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ShieldCheck } from "lucide-react";
import { BrandLink } from "../../components/brand-link";
import "../auth/access.css";

export function ControlLogin({ db }: { db: SupabaseClient }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    const fields = new FormData(event.currentTarget);
    try {
      const { error: signInError } = await db.auth.signInWithPassword({
        email: String(fields.get("email") ?? "").trim(),
        password: String(fields.get("password") ?? ""),
      });
      if (signInError) setError("Confira suas credenciais administrativas e tente novamente.");
    } catch {
      setError("O acesso administrativo está temporariamente indisponível.");
    } finally {
      setBusy(false);
    }
  }

  return <main className="control-gate">
    <BrandLink href="/" />
    <section aria-labelledby="control-login-heading">
      <header className="access-heading">
        <span className="access-symbol"><ShieldCheck aria-hidden="true" /></span>
        <h1 id="control-login-heading">Entrar no Control</h1>
        <p>Acesso exclusivo à administração da Katálu.</p>
      </header>
      <form className="access-fields" onSubmit={signIn} aria-busy={busy}>
        <label>E-mail administrativo<input name="email" type="email" autoComplete="username" required /></label>
        <label>Senha<input name="password" type="password" autoComplete="current-password" required /></label>
        {error && <p role="alert">{error}</p>}
        <button className="access-submit" type="submit" disabled={busy}>{busy ? "Entrando…" : "Entrar no Control"}</button>
      </form>
    </section>
  </main>;
}
