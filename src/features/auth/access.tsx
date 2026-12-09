import { useActionNotification } from "../../ui/vitrina/action-feedback";
import { commercialTermsEnabled } from "../legal/operator";
import {motion,useReducedMotion} from "motion/react";
import {RippleButton} from "../../ui/vitrina/motion/ripple-button";
import { ArrowLeft, ArrowRight, Eye, EyeOff, KeyRound, LoaderCircle, Mail, UserRound, ShieldCheck } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { useSession } from "../../lib/session";
import { brand } from "../../lib/brand";
import {normalizeStoreSlug,validNewStoreSlug,publicStoreDomain} from "../../lib/host-routing";
import { BrandLink } from "../../components/brand-link";
import { passwordMinimum, submitCredentials } from "./credentials";
import { TurnstileChallenge, turnstileSiteKey } from "./turnstile";
import { EmailConfirmation } from "./email-confirmation";
import type { PlanId } from "../platform-subscription/plan-account";
import type { Mode } from "./modes";
import "./access.css";

const copy = {
  entrar: { heading: "Acesse seu painel", description: `Entre para gerenciar suas lojas na ${brand.name}.`, action: "Entrar no painel" },
  cadastro: { heading: "Crie sua conta", description: `Escolha seu plano, confirme seu e-mail e prepare sua loja depois da contratação.`, action: "Criar minha conta" },
  recuperar: { heading: "Recupere sua senha", description: `Informe o e-mail que você usa para acessar a ${brand.name}.`, action: "Enviar link de recuperação" },
  redefinir: { heading: "Defina sua nova senha", description: "Escolha a senha que você vai usar no próximo acesso.", action: "Atualizar senha" },
} satisfies Record<Mode, { heading: string; description: string; action: string }>;

export function Access({ modo, plano, confirmacao }: { modo: Mode; plano?: PlanId; confirmacao?: "ok" | "reenviar" }) {
  const reduce=useReducedMotion();
  const { db, session, recovery } = useSession();
  const toast=useActionNotification();
  const [notice, setNotice] = useState<{ message: string; error?: boolean; field?: "repeat" }>();
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaAttempt, setCaptchaAttempt] = useState(0);
  const needsCaptcha = Boolean(turnstileSiteKey) && modo !== "redefinir";
  const [busy, setBusy] = useState(false);
  const [storeSlug,setStoreSlug]=useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [pendingEmail, setPendingEmail] = useState<string | null>(modo === "entrar" && confirmacao === "reenviar" ? "" : null);
  const { heading, description, action } = copy[modo];
  const maySubmit = modo !== "redefinir" || Boolean(session);

  useEffect(() => {
    if (!session || recovery) return;
    if (modo === "entrar") window.location.replace("/painel");
    if (modo === "cadastro") window.location.replace("/checkout");
  }, [session, recovery, modo, plano]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!db || busy || !maySubmit || (needsCaptcha && !captchaToken)) return;
    setBusy(true);
    setNotice(undefined);
    const form = event.currentTarget;
    try {
      const result = await submitCredentials(db, modo, new FormData(form), window.location.origin, Boolean(session), plano, captchaToken || undefined);
      if (result.kind === "panel") {
        window.location.replace(modo === "cadastro" ? "/checkout" : "/painel");
      } else if (result.kind === "confirmation") {
        setPendingEmail(result.email);

      } else if (result.kind === "recovery") {
        setNotice({ message: "Se houver uma conta para esse endereço, confira as instruções no e-mail." });
        toast("info","Se houver uma conta para esse endereço, confira as instruções no e-mail.");
      } else {
        if (modo === "entrar" && result.message === "Confirme seu e-mail antes de entrar.") setPendingEmail(String(new FormData(form).get("email") ?? "").trim());
        setNotice({ message: result.message, error: true, field: result.field });
        toast("error",result.message);
        if (result.field) form.querySelector<HTMLInputElement>('[name="repeat"]')?.focus();
      }
    } catch {
      setNotice({ message: "O acesso está indisponível no momento. Tente novamente.", error: true });
      toast("error","O acesso está indisponível no momento. Tente novamente.");
    } finally {
      setCaptchaToken("");
      setCaptchaAttempt(value => value + 1);
      setBusy(false);
    }
  }

  return <main className="ka-auth">
    <aside className="access-rail" aria-label={brand.name}>
      <BrandLink href="/" className="access-brand" tone="dark" />
      <div className="access-rail-content">
        <p>Da primeira vitrine ao próximo pedido.</p>
        <div className="access-graphic" aria-hidden="true"><div className="access-window"><img src="/landing/colecoes.webp" alt="" width={960} height={600}/></div><div className="access-device"><img src="/landing/product-mobile.webp" alt="" width={320} height={738}/></div></div>
      </div>
      <a className="access-home" href="/"><ArrowLeft size={16} aria-hidden="true" /> Voltar para o site</a>
    </aside>

    <section className="access-main" aria-labelledby="access-heading">
      <nav className="access-nav" aria-label="Acesso">
        <BrandLink href="/" className="access-brand access-mobile-brand" />
        {modo === "entrar" ? <a href="/acesso?modo=cadastro">Criar conta <ArrowRight size={15} aria-hidden="true" /></a> :
          <a href="/acesso">Voltar ao login <ArrowRight size={15} aria-hidden="true" /></a>}
      </nav>

      <motion.div key={modo} className="access-content" initial={reduce?false:{y:12}} animate={{y:0}} transition={{duration:reduce?0:.35}}> 
        <header className="access-heading">
          <span className="access-symbol" aria-hidden="true">{modo==="cadastro"?<UserRound size={22}/>:modo==="recuperar"?<Mail size={22}/>:<KeyRound size={22}/>}</span>
          <h1 id="access-heading">{heading}</h1><p>{description}</p>
        </header>
        {confirmacao === "ok" && <p className="access-feedback" role="status">Se você já confirmou seu e-mail, entre com sua senha para continuar.</p>}
        {!db ? <p className="access-feedback" role="alert">Banco indisponível.</p> : <form className="access-fields" onSubmit={submit} aria-busy={busy}>
          {modo === "cadastro" && <label>Seu nome<input name="full_name" autoComplete="name" minLength={2} required /></label>}
          {modo === "cadastro" && <label>Endereço da sua loja<input name="store_slug" required minLength={3} maxLength={32} autoComplete="off" autoCapitalize="none" spellCheck={false} value={storeSlug} onChange={e=>setStoreSlug(normalizeStoreSlug(e.target.value))} placeholder="minhaloja" aria-invalid={!!storeSlug&&!validNewStoreSlug(storeSlug)}/><small>{storeSlug||"minhaloja"}.{publicStoreDomain}{storeSlug&&!validNewStoreSlug(storeSlug)?" · Escolha outro endereço.":""}</small></label>}
          {modo !== "redefinir" && <label>E-mail<input type="email" name="email" autoComplete="email" required /></label>}
          {modo !== "recuperar" && <div className="access-password">
            <label htmlFor="access-password">Senha</label>
            <div>
              <input id="access-password" name="password" required type={showPassword ? "text" : "password"}
                minLength={passwordMinimum} autoComplete={modo === "entrar" ? "current-password" : "new-password"}
                aria-describedby={modo !== "entrar" ? "access-password-hint" : undefined} />
              <button type="button" className="access-password-toggle" onClick={() => setShowPassword(value => !value)}
                aria-pressed={showPassword} aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}>{showPassword ? <EyeOff size={19} /> : <Eye size={19} />}</button>
            </div>
            {modo === "entrar" ? <a className="access-recover" href="/acesso?modo=recuperar">Esqueceu a senha?</a> :
              <small id="access-password-hint">Use pelo menos {passwordMinimum} caracteres.</small>}
          </div>}
          {modo === "redefinir" && <label>Repita a senha<input name="repeat" type="password" autoComplete="new-password" required
            aria-invalid={notice?.field === "repeat"} aria-describedby={notice?.field === "repeat" ? "access-notice" : undefined} /></label>}
          {modo === "redefinir" && !maySubmit && <p className="access-feedback" role="status">{session === undefined ?
            "Verificando o link de recuperação…" : <>Abra o link recebido por e-mail ou <a href="/acesso?modo=recuperar">solicite outro</a>.</>}</p>}
          {notice && <p id="access-notice" className="access-feedback" data-error={notice.error} role={notice.error ? "alert" : "status"}>{notice.message}</p>}
          {modo === "cadastro" && commercialTermsEnabled && <label className="access-terms">
            <input name="accept_terms" type="checkbox" required />
            <span>Li e aceito os <a href="/termos" target="_blank" rel="noopener">Termos de Uso</a>. Consulte a <a href="/privacidade" target="_blank" rel="noopener">Política de Privacidade</a>.</span>
          </label>}
          {needsCaptcha && <TurnstileChallenge key={captchaAttempt} onToken={setCaptchaToken}/> }
          <RippleButton className="access-submit" type="submit" disabled={busy || !maySubmit || (modo==="cadastro"&&!validNewStoreSlug(storeSlug)) || (needsCaptcha && !captchaToken)}>
            {busy ? <>Aguarde… <LoaderCircle className="access-spinner" size={18} aria-hidden="true" /></> : <>{action} <ArrowRight size={16} aria-hidden="true" /></>}
          </RippleButton>
        </form>}
        <p className="access-security-note"><ShieldCheck size={16} aria-hidden="true"/> Acesso à sua conta individual.</p>
      </motion.div>

      <footer className="access-footer">
        {modo === "cadastro" && !commercialTermsEnabled && <p>Consulte os documentos antes de criar a conta.</p>}
        <a href="/termos">Termos de uso</a><a href="/privacidade">Privacidade</a><a href="/cookies">Cookies</a>
      </footer>
    </section>
    {pendingEmail !== null && db && <EmailConfirmation email={pendingEmail} db={db} recentlySent={modo === "cadastro"}
      onClose={() => setPendingEmail(null)} onCorrect={modo === "cadastro" ? () => {
        setPendingEmail(null);
        requestAnimationFrame(() => document.querySelector<HTMLInputElement>('input[name="email"]')?.select());
      } : undefined} />}
  </main>;
}
