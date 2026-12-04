import { ActionFeedback } from "../../ui/vitrina/action-feedback";
import { useState, type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { LoaderCircle,ArrowRight } from "lucide-react";
import {ControlAccessShell,SecretField} from "./access-shell";
import {TurnstileChallenge,turnstileSiteKey} from "../auth/turnstile";
import {RippleButton} from "../../ui/vitrina/motion/ripple-button";

export function ControlLogin({ db }: { db: SupabaseClient }) {
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaAttempt, setCaptchaAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || (turnstileSiteKey && !captchaToken)) return;
    setBusy(true);
    setError("");
    const fields = new FormData(event.currentTarget);
    try {
      const { error: signInError } = await db.auth.signInWithPassword({
        options: {captchaToken: captchaToken || undefined},
        email: String(fields.get("email") ?? "").trim(),
        password: String(fields.get("password") ?? ""),
      });
      if (signInError) setError("Confira suas credenciais administrativas e tente novamente.");
    } catch {
      setError("O acesso administrativo está temporariamente indisponível.");
    } finally {
      setCaptchaToken("");
      setCaptchaAttempt(value => value + 1);
      setBusy(false);
    }
  }

  return <ControlAccessShell title="Entrar no Control" description="Identifique-se para acessar a administração da Katálu." step="credentials">
    <form className="ca-form" onSubmit={signIn} aria-busy={busy}>
      <label className="ca-field">E-mail administrativo<input name="email" type="email" autoComplete="username" required disabled={busy}/></label>
      <SecretField label="Senha" name="password" autoComplete="current-password" disabled={busy}/>
      <ActionFeedback kind="error" className="ca-feedback" message={error}/>
      {turnstileSiteKey && <TurnstileChallenge key={captchaAttempt} onToken={setCaptchaToken}/> }
      <RippleButton className="ca-submit" type="submit" disabled={busy || Boolean(turnstileSiteKey && !captchaToken)}>{busy?<><LoaderCircle size={17} className="ca-spin"/> Entrando…</>:<>Entrar no Control <ArrowRight size={17}/></>}</RippleButton>
    </form>
  </ControlAccessShell>;
}
