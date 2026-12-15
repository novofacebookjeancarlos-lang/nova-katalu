import { useEffect, useRef, useState } from "react";
import { MailCheck } from "lucide-react";
import { BrandLink } from "../../components/brand-link";
import { browserDb } from "../../lib/supabase";
import { cleanAuthLinkPath } from "../../lib/host-routing";
import "./access.css";

type State = "loading" | "ready" | "working" | "confirmed" | "login" | "expired" | "used" | "invalid" | "retry";

export function EmailLink({ kind }: { kind: "signup" | "recovery" }) {
  const [state, setState] = useState<State>("loading");
  const [verifiedEmail, setVerifiedEmail] = useState("");
  const token = useRef("");
  const storageKey = useRef("");
  const busy = useRef(false);
  const recovering = kind === "recovery";

  useEffect(() => {
    let active = true;
    async function readLink(reuseCaptured = false) {
      if (busy.current) return;
      const url = new URL(window.location.href);
      const value = new URLSearchParams(url.hash.slice(1)).get("token_hash") ?? (reuseCaptured ? token.current : "");
      if (url.hash || url.search) window.history.replaceState(window.history.state, "", cleanAuthLinkPath(url));
      if (!/^[A-Za-z0-9_-]{32,160}$/.test(value)) {
        token.current = "";
        setState("invalid");
        return;
      }
      token.current = value;
      storageKey.current = "";
      setState("loading");
      let used = false;
      let key = "";
      try {
        const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
        key = "katalu:auth-link:" + kind + ":" + Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2,"0")).join("");
        used = Boolean(localStorage.getItem(key));
      } catch { /* Verification still works when browser storage is disabled. */ }
      if (active && token.current === value) {
        storageKey.current = key;
        setState(used ? "used" : "ready");
      }
    }
    const readHashChange = () => { void readLink(); };
    void readLink(true);
    window.addEventListener("hashchange", readHashChange);
    return () => { active = false; window.removeEventListener("hashchange", readHashChange); };
  }, [kind]);

  async function verify() {
    if (busy.current || !token.current) return;
    busy.current = true;
    setState("working");
    try {
      const db = browserDb();
      if (!db) {setState("retry");return;}
      const { data, error } = await db.auth.verifyOtp({token_hash:token.current,type:recovering?"recovery":"email"});
      if (error) {
        setState(error.code === "otp_expired" ? "expired" : error.code === "validation_failed" || error.code === "bad_json" ? "invalid" : "retry");
        return;
      }
      token.current = "";
      setVerifiedEmail(data.user?.email ?? "");
      try { if (storageKey.current) localStorage.setItem(storageKey.current,"1"); } catch { /* Storage is optional. */ }
      setState(data.session ? "confirmed" : "login");
    } catch { setState("retry"); }
    finally { busy.current = false; }
  }

  const copy = {
    loading: ["Verificando o link…", "Aguarde um instante."],
    ready: [recovering ? "Redefina sua senha" : "Confirme seu e-mail", recovering ? "Valide o link para escolher uma nova senha." : "Confirme o endereço para continuar a criação da sua loja."],
    working: ["Verificando o link…", "Aguarde um instante."],
    confirmed: [recovering ? "Link de recuperação validado" : "E-mail confirmado", recovering ? "Agora você pode escolher sua nova senha." : "Sua conta está pronta para criar sua loja."],
    login: [recovering ? "Não foi possível iniciar a recuperação" : "E-mail confirmado", recovering ? "Solicite outro link para redefinir a senha." : "A sessão não foi iniciada neste navegador. Entre com seu e-mail e sua senha para continuar."],
    expired: ["Link indisponível", "Ele pode ter expirado ou já ter sido utilizado em outro navegador. Solicite um novo link ou entre se sua conta já estiver confirmada."],
    used: ["Link já utilizado", "Este link já foi validado neste navegador."],
    invalid: ["Link inválido", "Confira se o endereço está completo ou solicite um novo link."],
    retry: ["Não foi possível verificar o link", "Tente novamente em instantes."],
  }[state];
  const requestUrl = recovering ? "/acesso?modo=recuperar" : "/acesso?confirmacao=reenviar";

  return <main className="access-link-page" data-admin-appearance="tailadmin" data-auth-page>
    <section className="access-confirmation" data-auth-card aria-labelledby="email-link-title">
      <div data-auth-brand><BrandLink href="/" /></div>
      <div className="access-confirmation-art"><MailCheck size={36} aria-hidden="true" /></div>
      <div className="access-confirmation-body" role="status">
        <h1 id="email-link-title">{copy[0]}</h1><p>{copy[1]}</p>{verifiedEmail && <strong className="access-confirmation-email">{verifiedEmail}</strong>}
      </div>
      <div className="access-confirmation-actions">
        {(state === "ready" || state === "retry") && <button className="access-submit" type="button" onClick={() => void verify()}>{state === "retry" ? "Tentar novamente" : recovering ? "Validar link de recuperação" : "Confirmar meu e-mail"}</button>}
        {state === "confirmed" && <a className="access-submit" href={recovering ? "/acesso?modo=redefinir" : "/painel"}>{recovering ? "Escolher nova senha" : "Acessar painel"}</a>}
        {["expired","invalid","login","used"].includes(state) && <><a href={requestUrl}>Solicitar novo link</a><a href={state === "login" && !recovering ? "/acesso?confirmacao=ok" : "/acesso"}>Entrar na conta</a></>}
      </div>
    </section>
  </main>;
}
