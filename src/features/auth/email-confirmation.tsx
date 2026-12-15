import {ActionButton,useActionLock} from "../../ui/vitrina/primitives";
import * as Dialog from "@radix-ui/react-dialog";
import type { SupabaseClient } from "@supabase/supabase-js";
import { MailCheck, X } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { TurnstileChallenge, turnstileSiteKey } from "./turnstile";

const cooldownMilliseconds = 60_000;

export function EmailConfirmation({ email, db, recentlySent, onClose, onCorrect }: {
  email: string; db: SupabaseClient; recentlySent: boolean; onClose: () => void; onCorrect?: () => void;
}) {
  const [address, setAddress] = useState(email);
  const [deadline, setDeadline] = useState(() => recentlySent ? Date.now() + cooldownMilliseconds : 0);
  const [now, setNow] = useState(Date.now);
  const [captcha, setCaptcha] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const lock=useActionLock();
  const [message, setMessage] = useState("");
  const remaining = Math.max(0, Math.ceil((deadline - now) / 1000));

  useEffect(() => {
    if (!deadline) return;
    const timer = window.setInterval(() => {
      const next = Date.now();
      setNow(next);
      if (next >= deadline) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [deadline]);

  async function resend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || remaining || !address.trim() || (turnstileSiteKey && !captcha)) return;
    if(!lock.acquire())return;setBusy(true);
    setNow(Date.now());
    setDeadline(Date.now() + cooldownMilliseconds);
    try {
      const { error } = await db.auth.resend({ type: "signup", email: address.trim(), options: {
        emailRedirectTo: window.location.origin + "/painel", captchaToken: captcha || undefined,
      } });
      setMessage(error ? "Não foi possível reenviar agora. Aguarde um minuto e tente novamente." : "Se houver um cadastro pendente, confira sua caixa de entrada e a pasta de spam.");
    } catch {
      setMessage("Não foi possível reenviar agora. Aguarde um minuto e tente novamente.");
    } finally {
      setCaptcha("");
      setAttempt(value => value + 1);
      lock.release();setBusy(false);
    }
  }

  return <Dialog.Root open onOpenChange={open => { if (!open) onClose(); }}><Dialog.Portal>
    <Dialog.Overlay className="access-confirmation-overlay" />
    <Dialog.Content className="access-confirmation" data-admin-appearance="tailadmin">
      <div className="access-confirmation-top"><Dialog.Close asChild><button type="button" aria-label="Fechar confirmação"><X size={20}/></button></Dialog.Close></div>
      <div className="access-confirmation-art" aria-hidden="true"><MailCheck size={38} strokeWidth={1.7}/></div>
      <div className="access-confirmation-body">
        <Dialog.Title>Confira seu e-mail</Dialog.Title>
        <Dialog.Description>Se este e-mail ainda não foi cadastrado, abra o link de confirmação. Confira também a pasta de spam. Se a conta já existe, refazer o cadastro não altera a senha original.</Dialog.Description>
        {email && <strong className="access-confirmation-email">{email}</strong>}
      </div>
      <form className="access-confirmation-resend access-fields" onSubmit={resend}>
        {!email && <label>E-mail<input type="email" required autoComplete="email" value={address} onChange={event => setAddress(event.target.value)} /></label>}
        {turnstileSiteKey && !remaining && <TurnstileChallenge key={attempt} onToken={setCaptcha}/>}
        <ActionButton className="access-submit" type="submit" busy={busy} disabled={Boolean(remaining || (turnstileSiteKey && !captcha))} feedback={{busyLabel:"Reenviando…"}}>{remaining ? `Reenviar e-mail em ${remaining}s` : "Reenviar e-mail"}</ActionButton>
        {message && <p role="status">{message}</p>}
        <a href="/acesso?modo=recuperar">Já tenho conta e não consigo entrar</a>
        {onCorrect && <button type="button" onClick={onCorrect}>Corrigir endereço de e-mail</button>}
      </form>
    </Dialog.Content>
  </Dialog.Portal></Dialog.Root>;
}
