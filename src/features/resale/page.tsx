import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Store } from "lucide-react";
import { browserDb } from "../../lib/supabase";
import { TurnstileChallenge, turnstileSiteKey } from "../auth/turnstile";
import { normalizeStoreSlug, publicStoreDomain } from "../../lib/host-routing";
import { BrandLink } from "../../components/brand-link";
import { ActionButton } from "../../ui/vitrina/primitives";
import { money } from "../commercial-ui/contracts";
import type { PixPayment } from "../commercial-core/pix-payment";
import "../auth/access.css";
import "./resale.css";

type Status = {
  state?: "new" | "pending" | "paid" | "reversed";
  slug?: string;
  mode?: "catalog" | "storefront";
  amountCents?: number;
  pix?: PixPayment | null;
  token?: string;
  message?: string;
};

async function request(body: Record<string,unknown>, token?: string): Promise<Status> {
  const response = await fetch("/api/revenda",{
    method:"POST",
    headers:{"Content-Type":"application/json",...(token?{Authorization:"Bearer "+token}:{})},
    body:JSON.stringify(body),
  });
  const data = await response.json() as Status;
  if (!response.ok) throw Error(data.message ?? "Não foi possível concluir a solicitação.");
  return data;
}

const modes = [
  {value:"catalog",name:"Catálogo",cents:7990,detail:"Receba pedidos pelo WhatsApp."},
  {value:"storefront",name:"Loja Virtual",cents:9700,detail:"Venda com carrinho e checkout."},
] as const;

function RegistrationForm({submit,busy,resume,onResume,captchaAttempt,captchaReady,onCaptchaToken}:{
  submit:(event:FormEvent<HTMLFormElement>)=>void;busy:boolean;resume:boolean;onResume:()=>void;
  captchaAttempt:number;captchaReady:boolean;onCaptchaToken:(token:string)=>void;
}) {
  const [name,setName]=useState("");
  const [customSlug,setCustomSlug]=useState<string|null>(null);
  const slug=customSlug??normalizeStoreSlug(name);
  return <form className="access-fields" onSubmit={submit} aria-busy={busy}>
    {!resume&&<>
      <label>Código do revendedor<input name="code" type="password" autoComplete="off" required maxLength={256}/></label>
      <label>Nome da loja<input name="name" value={name} onChange={event=>setName(event.target.value)} required minLength={2} maxLength={100}/></label>
      <label>Endereço da loja<input name="slug" value={slug} onChange={event=>setCustomSlug(normalizeStoreSlug(event.target.value))} required minLength={3} maxLength={32}/></label>
      <p className="access-feedback">{slug||"nomedaloja"}.{publicStoreDomain}</p>
    </>}
    <label>E-mail do cliente<input name="email" type="email" autoComplete="username" required maxLength={254}/></label>
    <label>{resume?"Senha":"Senha inicial do cliente"}<input name="password" type="password" autoComplete={resume?"current-password":"new-password"} required minLength={8} maxLength={72}/></label>
    {turnstileSiteKey && <TurnstileChallenge key={captchaAttempt} onToken={onCaptchaToken}/>}
    <ActionButton type="submit" busy={busy} disabled={busy || !captchaReady}>{resume?"Entrar para continuar":"Cadastrar loja"}</ActionButton>
    <ActionButton type="button" variant="secondary" onClick={onResume}>{resume?"Cadastrar outra loja":"Já cadastrei uma loja"}</ActionButton>
  </form>;
}

function PaymentForm({status,busy,onPay}:{status:Status;busy:boolean;onPay:(event:FormEvent<HTMLFormElement>)=>void}) {
  const [mode,setMode]=useState<string>(status.mode??"");
  const availableModes=modes.filter(option=>!status.mode||option.value===status.mode);
  const selected=availableModes.find(option=>option.value===mode);
  return <form className="access-fields resale-payment" onSubmit={onPay} aria-busy={busy}>
    <fieldset className="resale-license-group" disabled={busy}>
      <legend>Escolha a licença</legend>
      <div className="resale-license-options">
        {availableModes.map(option=>
          <label key={option.value} className="resale-license-option">
            <input className="resale-license-radio" type="radio" name="mode" value={option.value}
              checked={mode===option.value} onChange={()=>setMode(option.value)} required/>
            <span className="resale-license-copy">
              <span className="resale-license-top"><strong>{option.name}</strong><strong className="resale-license-price">{money(option.cents)}</strong></span>
              <small>{option.detail}</small>
            </span>
            <span className="resale-license-indicator" aria-hidden="true"/>
          </label>)}
      </div>
    </fieldset>
    {selected&&<div className="resale-payment-summary" aria-live="polite">
      <span>Licença selecionada</span><strong>{selected.name} · {money(selected.cents)}</strong>
    </div>}
    <div className="resale-billing-fields">
      <label>Nome de quem paga<input name="billingName" autoComplete="name"
        required minLength={3} maxLength={120} placeholder="Nome completo"/></label>
      <label>CPF ou CNPJ de quem paga<input name="cpfCnpj"
        required maxLength={20} inputMode="numeric" placeholder="CPF ou CNPJ"/></label>
    </div>
    <div className="resale-payment-footer">
      <p>Pagamento único, sem mensalidade.</p>
      <ActionButton type="submit" busy={busy} disabled={busy||!selected}>Gerar Pix</ActionButton>
    </div>
  </form>;
}

function usePixStatus(token: string, state: Status["state"], setStatus: (value: Status)=>void) {
  useEffect(()=>{
    if (!token || state!=="pending") return;
    let stopped=false;
    let timer: ReturnType<typeof setTimeout>;
    async function check() {
      try {
        const next=await request({action:"status"},token);
        if (!stopped) {
          setStatus(next);
          if (next.state==="pending") timer=setTimeout(check,3500);
        }
      } catch {
        if (!stopped) timer=setTimeout(check,7000);
      }
    }
    timer=setTimeout(check,3500);
    return ()=>{stopped=true;clearTimeout(timer);};
  },[token,state,setStatus]);
}

function usePanelEntry(token: string, state: Status["state"], setError: (value: string)=>void) {
  const entering=useRef(false);
  async function enter() {
    if (entering.current) return;
    entering.current=true;
    try {
      const next=await request({action:"enter"},token);
      if (!next.token) throw Error("Não foi possível abrir o painel.");
      const base = import.meta.env.VITE_USELINK_BASE_DOMAIN?.trim() || publicStoreDomain;
      const here = window.location.hostname;
      const origin = here===base || here.endsWith("."+base) ? "https://app."+base : window.location.origin;
      window.location.replace(origin+"/revenda-entrada#"+encodeURIComponent(next.token));
    } catch (cause) { entering.current=false;setError(cause instanceof Error?cause.message:"Não foi possível abrir o painel."); }
  }
  useEffect(()=>{
    if (state!=="paid" || !token) return;
    const redirect=setTimeout(()=>{void enter();},1000);
    return ()=>clearTimeout(redirect);
  },[state,token]);
  return enter;
}

function useResaleFlow() {
  const db=useMemo(browserDb,[]);
  const [token,setToken]=useState("");
  const [status,setStatus]=useState<Status>({});
  const [busy,setBusy]=useState(false);
  const [resume,setResume]=useState(false);
  const [error,setError]=useState("");
  const [captchaToken,setCaptchaToken]=useState("");
  const [captchaAttempt,setCaptchaAttempt]=useState(0);
  const captchaReady = !turnstileSiteKey || Boolean(captchaToken);
  usePixStatus(token,status.state,setStatus);
  const enter=usePanelEntry(token,status.state,setError);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !db || (!token && !captchaReady)) return;
    setBusy(true);
    setError("");
    const fields=Object.fromEntries(new FormData(event.currentTarget));
    let registered=false;
    try {
      if (token) { setStatus(await request({action:"pay",...fields},token));return; }
      // No password grant on the Worker: Admin creates the user, then the
      // browser spends its Turnstile token on exactly one Supabase Auth login.
      if (!resume) { await request({action:"register",...fields});registered=true; }
      const result=await db.auth.signInWithPassword({
        email:String(fields.email).trim().toLowerCase(),
        password:String(fields.password),
        options:{captchaToken:captchaToken||undefined},
      });
      if (result.error?.code==="captcha_failed") {
        throw Error("A verificação de segurança expirou ou falhou. Refazer a verificação e tentar novamente.");
      }
      if (result.error || !result.data.session) throw Error("Confira o e-mail e a senha da loja.");
      const access=result.data.session.access_token;
      const next=await request({action:"resume"},access);
      setToken(access);
      setStatus(next);
    } catch (cause) {
      const reason=cause instanceof Error?cause.message:"Não foi possível concluir.";
      if (registered) {
        setResume(true);
        setError("A conta foi criada, mas não foi possível continuar: "+reason+" Use Entrar para continuar; não recadastre a loja.");
      } else setError(reason);
    }
    finally {
      if (!token) { setCaptchaToken("");setCaptchaAttempt(n=>n+1); }
      setBusy(false);
    }
  }
  function toggleResume() { setResume(!resume);setCaptchaToken("");setCaptchaAttempt(n=>n+1);setError(""); }
  return {signedIn:!!token,status,busy,resume,error,submit,enter,toggleResume,setError,captchaAttempt,captchaReady,setCaptchaToken};
}

function PixCard({pix,onError}:{pix:PixPayment;onError:(value:string)=>void}) {
  const [copied,setCopied]=useState(false);
  async function copyPix() {
    try { await navigator.clipboard.writeText(pix.payload);setCopied(true); }
    catch { onError("Não foi possível copiar automaticamente. Selecione o código Pix abaixo."); }
  }
  return <div className="access-fields">
    <p role="status">Aguardando confirmação de {money(pix.amountCents)}.</p>
    <img src={"data:image/png;base64,"+pix.encodedImage} alt="QR Code Pix" width={200} height={200}/>
    <label>Pix Copia e Cola<input readOnly value={pix.payload} onFocus={event=>event.target.select()}/></label>
    <ActionButton type="button" variant="secondary" onClick={()=>void copyPix()}>{copied?"Copiado":"Copiar código Pix"}</ActionButton>
  </div>;
}

export function ResalePage() {
  const {signedIn,status,busy,resume,error,submit,enter,toggleResume,setError,captchaAttempt,captchaReady,setCaptchaToken}=useResaleFlow();
  return <main className="ka-auth" data-admin-appearance="tailadmin">
    <aside className="access-rail" aria-label="Revenda Katáluu">
      <BrandLink className="access-brand" tone="dark"/>
      <div className="access-rail-content"><p>Monte a próxima loja do seu cliente.</p>
        <div className="access-graphic" aria-hidden="true"><div className="access-window">
          <img src="/landing/colecoes.webp" alt="" width={960} height={600}/>
        </div></div>
      </div>
    </aside>
    <section className="access-main">
      <nav className="access-nav" aria-label="Revenda"><BrandLink className="access-brand access-mobile-brand"/><span>Área do revendedor</span></nav>
      <div className="access-content onboarding-first">
        <header className="access-heading">
          <span className="access-symbol"><Store size={22} aria-hidden="true"/></span>
          <h1>{!signedIn ? resume?"Retomar cadastro":"Cadastrar loja de cliente" : status.state==="paid" ? "Pagamento aprovado" : "Escolha a licença da loja"}</h1>
          {status.slug&&<p>{status.slug}.{publicStoreDomain}</p>}
        </header>
        {!signedIn&&<RegistrationForm submit={submit} busy={busy} resume={resume} onResume={toggleResume}
          captchaAttempt={captchaAttempt} captchaReady={captchaReady} onCaptchaToken={setCaptchaToken}/>}
        {signedIn&&status.state==="new"&&<PaymentForm status={status} busy={busy} onPay={submit}/>}
        {signedIn&&status.state==="pending"&&!status.pix&&<>
          <p role="status">Aguardando o Pix. Se ele ainda não foi gerado, confirme os dados do pagador.</p>
          <PaymentForm key={status.mode} status={status} busy={busy} onPay={submit}/>
        </>}
        {status.pix&&<PixCard key={status.pix.id} pix={status.pix} onError={setError}/>}
        {status.state==="paid"&&<ActionButton type="button" onClick={()=>void enter()}>Abrir painel</ActionButton>}
        {status.state==="reversed"&&<p role="status">O pagamento foi cancelado ou estornado. Fale com o suporte para retomar a contratação.</p>}
        {error&&<p role="alert" className="access-feedback" data-error="true">{error}</p>}
      </div>
    </section>
  </main>;
}
