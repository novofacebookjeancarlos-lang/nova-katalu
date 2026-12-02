import { BrandLink } from "../../components/brand-link";
import { useEffect, useState, type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";

/** Segundo fator obrigatório para operar dados globais da plataforma. */
export function ControlMfa({ db }: { db: SupabaseClient }) {
  const [factorId, setFactorId] = useState("");
  const [qrCode, setQrCode] = useState("");
  const [secret, setSecret] = useState("");
  const [code, setCode] = useState("");
  const [state, setState] = useState<"loading" | "enroll" | "verify" | "error">("loading");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let mounted = true;
    void (async () => {
      try {
        const { data: existing, error: listError } = await db.auth.mfa.listFactors();
        if (listError) throw listError;
        const verified = existing.totp.find(factor => factor.status === "verified");
        if (verified) {
          if (!mounted) return;
          setFactorId(verified.id); setState("verify");
          return;
        }
        const { data: enrollment, error: enrollError } = await db.auth.mfa.enroll({
          factorType: "totp", friendlyName: "Control Katálu",
        });
        if (enrollError) throw enrollError;
        if (!mounted) return;
        setFactorId(enrollment.id);
        setQrCode(enrollment.totp.qr_code);
        setSecret(enrollment.totp.secret);
        setState("enroll");
      } catch {
        if (mounted) { setState("error"); setMessage("Não foi possível iniciar a autenticação de dois fatores."); }
      }
    })();
    return () => { mounted = false; };
  }, [db]);

  async function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!factorId || busy || !/^\d{6}$/.test(code)) return;
    setBusy(true); setMessage("");
    try {
      const { error } = await db.auth.mfa.challengeAndVerify({ factorId, code });
      if (error) throw error;
      const { data: session, error: refreshError } = await db.auth.refreshSession();
      if (refreshError || !session.session) throw refreshError ?? new Error("Sessão expirada.");
      const { data: level, error: levelError } = await db.auth.mfa.getAuthenticatorAssuranceLevel();
      if (levelError || level.currentLevel !== "aal2") throw new Error("Verificação adicional necessária.");
      window.location.replace("/control");
    } catch {
      setMessage("Código inválido ou sessão expirada. Confira o aplicativo e tente novamente.");
      setBusy(false);
    }
  }

  return <main className="control-gate"><BrandLink />
    <h1>Proteja o acesso ao Control</h1>
    <p>O Control exige um código adicional de um aplicativo autenticador antes de mostrar dados dos clientes.</p>
    {state === "loading" && <p role="status">Verificando autenticação de dois fatores…</p>}
    {state === "enroll" && <>
      <p>Configure o segundo fator no seu aplicativo autenticador. O código muda periodicamente.</p>
      {qrCode && <img src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(qrCode)}`}
        alt="Código QR para configurar o aplicativo autenticador" width={220} height={220} />}
      <p>Ou cadastre manualmente esta chave, somente neste dispositivo:</p>
      <code>{secret}</code>
    </>}
    {(state === "enroll" || state === "verify") && <form onSubmit={event => void verify(event)}>
      <label htmlFor="control-mfa-code">Código de seis números do aplicativo</label>
      <input id="control-mfa-code" type="text" inputMode="numeric" autoComplete="one-time-code"
        pattern="[0-9]{6}" minLength={6} maxLength={6} required
        value={code} onChange={event => setCode(event.target.value.replace(/[^0-9]/g, ""))} />
      <button type="submit" disabled={busy || code.length !== 6}>
        {busy ? "Verificando…" : "Verificar e entrar no Control"}
      </button>
    </form>}
    {message && <p role="alert">{message}</p>}
    {state === "error" && <button type="button" onClick={() => window.location.reload()}>Tentar novamente</button>}
    <p><a href="/painel">Voltar ao painel</a></p>
  </main>;
}
