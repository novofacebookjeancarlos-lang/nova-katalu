import { ActionFeedback } from "../../ui/vitrina/action-feedback";
import { useState, type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import {ControlAccessShell,SecretField} from "./access-shell";
import {RippleButton} from "../../ui/vitrina/motion/ripple-button";
import {LoaderCircle,ShieldCheck} from "lucide-react";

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

  return <ControlAccessShell title="Código de acesso ao Control" description="Informe o código adicional da administração para continuar." step="code">
    <form className="ca-form" onSubmit={unlock} aria-busy={busy}>
      <SecretField label="Código de acesso" name="code" autoComplete="off" maxLength={72} disabled={busy}/>
      <ActionFeedback kind="error" className="ca-feedback" message={message}/>
      <RippleButton className="ca-submit" type="submit" disabled={busy}>{busy?<><LoaderCircle size={17} className="ca-spin"/> Verificando…</>:<>Entrar no Control <ShieldCheck size={17}/></>}</RippleButton>
    </form>
  </ControlAccessShell>;
}
