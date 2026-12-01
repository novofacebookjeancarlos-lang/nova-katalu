import { BrandLink } from "../components/brand-link";
import { ArrowRight, Eye, EyeOff, Store, ShieldCheck } from "lucide-react";
import "../styles/remote-auth.css";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect,useState,type FormEvent } from "react";
import { useSession } from "../lib/session";

const modes = ["entrar","cadastro","recuperar","redefinir"] as const;
type Mode = typeof modes[number];
const labels: Record<Mode,string> = {
  entrar:"Entrar", cadastro:"Criar conta", recuperar:"Recuperar senha", redefinir:"Definir nova senha",
};

export const Route = createFileRoute("/acesso")({
  ssr:false,
  validateSearch:(search:Record<string,unknown>) => ({ modo:modes.find(mode => mode === search.modo) ?? "entrar" }),
  component:Access,
});

function Access() {
  const { modo } = Route.useSearch();
  const { db,session,recovery } = useSession();
  const [message,setMessage] = useState("");
  const [busy,setBusy] = useState(false);
  const [showPassword,setShowPassword] = useState(false);
  const [emailPending,setEmailPending] = useState("");
  useEffect(() => {
    if (session && !recovery && modo === "entrar") window.location.replace("/painel");
  },[session,recovery,modo]);

  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!db) return;
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const fullName = String(form.get("full_name") ?? "").trim();
    const password = String(form.get("password") ?? "");
    const origin = window.location.origin;
    setBusy(true);
    setMessage("");
    try {
      if (modo === "recuperar") {
        const {error} = await db.auth.resetPasswordForEmail(email,{redirectTo:`${origin}/acesso?modo=redefinir`});
        if (error) throw error;
        setMessage("Se houver uma conta para esse endereço, confira as instruções no e-mail.");
      } else if (modo === "redefinir") {
        if (!session) throw new Error("Abra o link de recuperação recebido por e-mail.");
        if (password !== form.get("repeat")) throw new Error("As senhas precisam ser iguais.");
        const {error} = await db.auth.updateUser({password});
        if (error) throw error;
        window.location.replace("/painel");
      } else if (modo === "cadastro") {
        const {data,error} = await db.auth.signUp({email,password,options:{emailRedirectTo:`${origin}/painel`, data:{full_name:fullName}}});
        if (error) throw error;
        if (data.session) window.location.replace("/painel");
        else { setMessage("Enviamos um link de confirmação. Abra o e-mail para continuar."); setEmailPending(email); }
      } else {
        const {error} = await db.auth.signInWithPassword({email,password});
        if (error) throw error;
        window.location.replace("/painel");
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Tente novamente.");
    } finally {setBusy(false);}
  }

  return <main className="remote-access">
    <aside className="remote-access-sidebar" aria-label="Apresentação da plataforma">
      <BrandLink />
      <div className="remote-access-story">
        <span className="remote-access-feature-icon"><Store size={24} aria-hidden="true" /></span>
        <h2>Seu negócio merece uma vitrine incrível.</h2>
        <p>Cadastre seus produtos, receba pedidos e acompanhe seu crescimento. Tudo em um só lugar.</p>
        <div className="remote-access-sample" aria-hidden="true"><div className="remote-access-sample-top"><span>Seu painel de vendas</span><span>Hoje</span></div>
          <div className="remote-access-sample-number">R$ 2.490,00 <span>↗</span></div>
          <div className="remote-access-sample-bars"><span/><span/><span/><span/><span/><span/><span/></div>
          <div className="remote-access-sample-foot"><span>Pedidos recebidos</span><strong>32</strong></div>
        </div>
        <div className="remote-access-benefits"><span><ShieldCheck size={18} /> Uma plataforma completa</span><span><Store size={18} /> Sua loja, do seu jeito</span></div>
      </div>
      <div className="remote-access-orb" aria-hidden="true" />
      <small>Vitrina · Seu negócio online</small>
    </aside>
    <section className="remote-access-panel">
      <nav className="remote-access-switch" aria-label="Opções de acesso">
        {modo === "cadastro" ? <>Já tem uma conta? <a href="/acesso">Entrar</a></> :
        <>É novo por aqui? <a href="/acesso?modo=cadastro">Criar conta</a></>}
      </nav>
      <div className="remote-access-center">
        <div className="remote-access-mobile-brand"><BrandLink /></div>
        <span className="remote-access-mark"><Store size={24} aria-hidden="true" /></span>
        <h1>{modo === "cadastro" ? "Boas-vindas à Vitrina 👋" : modo === "entrar" ? "Bem-vindo de volta" : labels[modo]}</h1>
        <p className="remote-access-caption">{modo === "cadastro" ? "Crie sua conta e comece a montar a loja dos seus sonhos." : modo === "entrar" ? "Entre com suas informações para acessar seu espaço." : "Informe seus dados abaixo para continuar."}</p>
        {db ? <form className="remote-access-form" onSubmit={submit}>
          {modo === "cadastro" && <label>Seu nome<input type="text" name="full_name" placeholder="Como podemos chamar você?" autoComplete="name" minLength={2} required /></label>}
          {modo !== "redefinir" && <label>E-mail<input type="email" name="email" placeholder="voce@empresa.com.br" autoComplete="email" required /></label>}
          {modo !== "recuperar" && <label>Senha<div className="remote-access-password">
            <input type={showPassword ? "text" : "password"} name="password" placeholder="Mínimo de 8 caracteres" minLength={8} autoComplete={modo==="entrar"?"current-password":"new-password"} required />
            <button type="button" onClick={() => setShowPassword(v => !v)} aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}>{showPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button>
          </div></label>}
          {modo === "redefinir" && <label>Repita a senha<input type="password" name="repeat" autoComplete="new-password" required /></label>}
          {modo === "entrar" && <a className="remote-access-forgot" href="/acesso?modo=recuperar">Esqueceu a senha?</a>}
          {modo === "cadastro" && <p className="remote-access-agreement">Ao criar a conta, você concorda com os <a href="/termos">Termos de uso</a> e a <a href="/privacidade">Política de privacidade</a>.</p>}
          <button className="remote-access-submit" disabled={busy}>{busy?"Aguarde…":modo === "cadastro" ? "Criar minha conta" : modo === "entrar" ? "Entrar no painel" : labels[modo]} {!busy && <ArrowRight size={17} aria-hidden="true" />}</button>
          {message && <p className="remote-access-status" role="status">{message}</p>}
        </form> : <p role="alert">Banco indisponível.</p>}
        <p className="remote-access-bottom">{modo === "cadastro" ? "Já tem uma conta?" : "Ainda não tem uma conta?"} <a href={modo === "cadastro" ? "/acesso" : "/acesso?modo=cadastro"}>{modo === "cadastro" ? "Entrar" : "Começar agora"}</a></p>
      </div>
    </section>
    {emailPending && <div className="remote-email-overlay" role="presentation">
      <section className="remote-email-dialog" role="dialog" aria-modal="true" aria-labelledby="remote-email-title">
        <span className="remote-email-illustration" aria-hidden="true">✉</span>
        <h2 id="remote-email-title">Confira seu e-mail</h2>
        <p>Enviamos um link de verificação para <strong>{emailPending}</strong>. Confirme seu endereço para acessar sua loja.</p>
        <button type="button" onClick={() => setEmailPending("")}>Entendi</button>
      </section>
    </div>}
  </main>;
}
