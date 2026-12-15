import {ActionButton,useActionLock} from "../../ui/vitrina/primitives";
import { ControlAccessShell } from "./access-shell";
import { useEffect, useState, type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";

/** Segundo fator obrigatório para operar dados globais da plataforma. */
export function ControlMfa({ db }: { db: SupabaseClient }) {
  const [pendingId, setPendingId] = useState("");
  const [factorId, setFactorId] = useState("");
  const [verifiedFactors,setVerifiedFactors]=useState<{id:string;label:string}[]>([]);
  const [qrCode, setQrCode] = useState("");
  const [secret, setSecret] = useState("");
  const [code, setCode] = useState("");
  const [state, setState] = useState<"loading" | "setup" | "enroll" | "verify" | "error">("loading");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const lock=useActionLock();

  useEffect(() => {
    let mounted = true;
    void (async () => {
      try {
        const { data: existing, error: listError } = await db.auth.mfa.listFactors();
        if (listError) throw listError;
        const verified = existing.totp.filter(factor => factor.status === "verified");
        if (verified.length) {
          if (!mounted) return;
          setVerifiedFactors(verified.map((f,i)=>({id:f.id,label:f.friendly_name||`Autenticador ${i+1}`})));
          setFactorId(verified[0].id); setState("verify");
          return;
        }
        if (!mounted) return;
        const pending = existing.all.find(factor =>
          factor.factor_type === "totp" && factor.status === "unverified" &&
          factor.friendly_name === "Control Katálu");
        setPendingId(pending?.id ?? "");
        setState("setup");
      } catch {
        if (mounted) { setState("error"); setMessage("Não foi possível iniciar a autenticação de dois fatores."); }
      }
    })();
    return () => { mounted = false; };
  }, [db]);

  async function enroll() {
    if (busy) return;
    if(!lock.acquire())return;setBusy(true);
    setMessage("");
    try {
      if (pendingId) {
        const { data, error } = await db.auth.mfa.listFactors();
        if (error) throw error;
        const verified = data.totp.find(factor => factor.status === "verified");
        if (verified) {
          setFactorId(verified.id);
          setState("verify");
          return;
        }
        const pending = data.all.find(factor => factor.id === pendingId &&
          factor.status === "unverified" && factor.factor_type === "totp" &&
          factor.friendly_name === "Control Katálu");
        if (pending) {
          const { error: removalError } = await db.auth.mfa.unenroll({ factorId: pending.id });
          if (removalError) throw removalError;
        }
        setPendingId("");
      }
      const { data, error } = await db.auth.mfa.enroll({
        factorType: "totp", friendlyName: "Control Katálu",
      });
      if (error) throw error;
      setFactorId(data.id);
      setQrCode(data.totp.qr_code);
      setSecret(data.totp.secret);
      setState("enroll");
    } catch {
      setState("error");
      setMessage("Não foi possível configurar o autenticador. Atualize a página para tentar novamente.");
    } finally {
      lock.release();setBusy(false);
    }
  }

  async function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!factorId || busy || !/^\d{6}$/.test(code)) return;
    if(!lock.acquire())return;setBusy(true); setMessage("");
    try {
      const { error } = await db.auth.mfa.challengeAndVerify({ factorId, code });
      if (error) throw error;
      const { data: session, error: refreshError } = await db.auth.refreshSession();
      if (refreshError || !session.session) throw refreshError ?? new Error("Sessão expirada.");
      const { data: level, error: levelError } = await db.auth.mfa.getAuthenticatorAssuranceLevel();
      if (levelError || level.currentLevel !== "aal2") throw new Error("Verificação adicional necessária.");
      const verified = await db.rpc("control_verified_admin_session");
      if (verified.error || verified.data !== true) throw Error("Sessão administrativa não confirmada.");
      setSecret(""); setQrCode(""); setCode("");
      window.location.replace("/control");
    } catch {
      setMessage("Código inválido ou sessão expirada. Confira o aplicativo e tente novamente.");
      lock.release();setBusy(false);
    }
  }

  return <ControlAccessShell title="Proteja o acesso ao Control" description="Confirme o código do seu aplicativo autenticador antes de acessar dados administrativos." step="code"><div className="ca-form">
    {state === "loading" && <p role="status">Verificando autenticação de dois fatores…</p>}
    {state === "setup" && <>
      {pendingId && <p>Uma configuração anterior ficou pendente. Ao reiniciar, use o novo código QR no seu aplicativo.</p>}
      <ActionButton type="button" busy={busy} feedback={{busyLabel:"Preparando…"}} onClick={()=>void enroll()}>{pendingId ? "Reiniciar configuração do autenticador" : "Configurar autenticador"}</ActionButton>
    </>}
    {state === "enroll" && <>
      <p>Configure o segundo fator no seu aplicativo autenticador. O código muda periodicamente.</p>
      {qrCode && <img src={qrCode.startsWith("data:image/svg+xml") ? qrCode : `data:image/svg+xml;charset=utf-8,${encodeURIComponent(qrCode)}`}
        alt="Código QR para configurar o aplicativo autenticador" width={220} height={220} />}
      <p>Ou cadastre manualmente esta chave, somente neste dispositivo:</p>
      <code>{secret}</code>
    </>}
    {(state === "enroll" || state === "verify") && <form className="ca-form" onSubmit={event => void verify(event)}>
      {verifiedFactors.length>1&&<label className="ca-field">Autenticador<select value={factorId} onChange={e=>{setFactorId(e.target.value);setCode("");}} disabled={busy}>{verifiedFactors.map(f=><option key={f.id} value={f.id}>{f.label}</option>)}</select></label>}
      <label className="ca-field" htmlFor="control-mfa-code">Código de seis números do aplicativo</label>
      <input id="control-mfa-code" className="ca-mfa-code" type="text" inputMode="numeric" autoComplete="one-time-code"
        pattern="[0-9]{6}" minLength={6} maxLength={6} required
        value={code} onChange={event => setCode(event.target.value.replace(/[^0-9]/g, ""))} />
      <ActionButton className="ca-submit" type="submit" busy={busy} disabled={code.length!==6} feedback={{busyLabel:"Verificando…"}}>Verificar e entrar no Control</ActionButton>
    </form>}
    {message && <p role="alert">{message}</p>}
    {state === "error" && <button type="button" onClick={() => window.location.reload()}>Tentar novamente</button>}
    <p>Perdeu o autenticador? Use outro fator já cadastrado ou solicite recuperação ao responsável autorizado. Não existe código compartilhado de recuperação.</p>
    <button type="button" className="control-secondary" onClick={()=>void db.auth.signOut({scope:"local"}).then(()=>window.location.replace("/control"))}>Sair e trocar conta</button>
  </div></ControlAccessShell>;
}
