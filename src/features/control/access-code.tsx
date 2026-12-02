import { useState, type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { BrandLink } from "../../components/brand-link";

export function ControlCode({ db }: { db: SupabaseClient }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function unlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage("");
    const form = event.currentTarget;
    const code = String(new FormData(form).get("code") ?? "");
    try {
      const { data, error } = await db.rpc("unlock_control_code", { p_code: code });
      if (error) throw error;
      if (data === true) {
        window.location.reload();
        return;
      }
      form.reset();
      setMessage("Código inválido ou limite de tentativas atingido. Se necessário, aguarde 15 minutos.");
    } catch {
      setMessage("Não foi possível verificar o código agora. Tente novamente.");
    }
    setBusy(false);
  }

  return <main className="control-gate">
    <BrandLink href="/" />
    <h1>Código de acesso ao Control</h1>
    <p>Informe o código adicional da administração.</p>
    <form className="access-fields" onSubmit={unlock} aria-busy={busy}>
      <label>Código de acesso<input type="password" name="code" maxLength={72} autoComplete="off" required /></label>
      <button type="submit" disabled={busy}>{busy ? "Verificando…" : "Entrar no Control"}</button>
    </form>
    {message && <p role="alert">{message}</p>}
  </main>;
}
