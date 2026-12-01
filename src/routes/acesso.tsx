import { BrandLink } from "../components/brand-link";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { useSession } from "../lib/session";
import "../components/remote-ui.css";

const modes = ["entrar", "cadastro", "recuperar", "redefinir"] as const;
type Mode = (typeof modes)[number];
const labels: Record<Mode, string> = {
  entrar: "Entrar", cadastro: "Criar conta", recuperar: "Recuperar senha", redefinir: "Definir nova senha",
};
const subtitles: Record<Mode, string> = {
  entrar: "Acesse sua loja e continue de onde parou.",
  cadastro: "Configure seu catálogo ou loja virtual em poucos passos.",
  recuperar: "Enviaremos um link para recuperar o acesso à sua conta.",
  redefinir: "Escolha uma senha segura para voltar ao seu painel.",
};

export const Route = createFileRoute("/acesso")({
  ssr: false,
  validateSearch: (search: Record<string, unknown>) => ({ modo: modes.find(mode => mode === search.modo) ?? "entrar" }),
  component: Access,
});

function Access() {
  const { modo } = Route.useSearch();
  const { db, session, recovery } = useSession();
  const [message, setMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (session && !recovery && modo === "entrar") window.location.replace("/painel");
  }, [session, recovery, modo]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!db) return;
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    const origin = window.location.origin;
    setBusy(true);
    setMessage("");
    setErrorMessage(false);
    try {
      if (modo === "recuperar") {
        const { error } = await db.auth.resetPasswordForEmail(email, { redirectTo: `${origin}/acesso?modo=redefinir` });
        if (error) throw error;
        setMessage("Se houver uma conta para esse endereço, confira as instruções no e-mail.");
      } else if (modo === "redefinir") {
        if (!session) throw new Error("Abra o link de recuperação recebido por e-mail.");
        if (password !== form.get("repeat")) throw new Error("As senhas precisam ser iguais.");
        const { error } = await db.auth.updateUser({ password });
        if (error) throw error;
        window.location.replace("/painel");
      } else if (modo === "cadastro") {
        const fullName = String(form.get("full_name") ?? "").trim();
        const { data, error } = await db.auth.signUp({
          email, password, options: { emailRedirectTo: `${origin}/painel`, data: { full_name: fullName } },
        });
        if (error) throw error;
        if (data.session) window.location.replace("/painel");
        else setMessage("Enviamos um link de confirmação. Abra o e-mail para continuar.");
      } else {
        const { error } = await db.auth.signInWithPassword({ email, password });
        if (error) throw error;
        window.location.replace("/painel");
      }
    } catch (error) {
      setErrorMessage(true);
      setMessage(error instanceof Error ? error.message : "Tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  const newAccount = modo === "cadastro";
  return <main className="vr-auth">
    <aside className="vr-auth-side" aria-label="Sobre a Vitrina">
      <BrandLink />
      <div className="vr-auth-side-copy">
        <h2>Seu negócio em um só lugar.</h2>
        <p>Gerencie seus produtos, acompanhe pedidos e personalize sua vitrine com uma plataforma feita para vender.</p>
        <div className="vr-auth-preview" aria-hidden="true">
          <div className="vr-auth-preview-heading"><strong>Minha loja</strong><span>Visão geral</span></div>
          <div className="vr-auth-preview-bars"><span /><span /><span /></div>
        </div>
      </div>
      <small className="vr-auth-side-footer">Vitrina · Catálogos e lojas virtuais</small>
    </aside>
    <section className="vr-auth-main" aria-label="Acesso à plataforma">
      <div className="vr-auth-top">
        {newAccount ? <>Já tem uma conta? <a href="/acesso">Entrar</a></>
          : <>Novo por aqui? <a href="/acesso?modo=cadastro">Criar conta</a></>}
      </div>
      <div className="vr-auth-formwrap">
        <header className="vr-auth-title"><h1>{newAccount ? "Bem-vindo à Vitrina" : labels[modo]}</h1><p>{subtitles[modo]}</p></header>
        {db ? <form className="vr-auth-form" onSubmit={submit}>
          {newAccount && <label>Seu nome<input type="text" name="full_name" autoComplete="name" maxLength={120} required placeholder="Como podemos chamar você?" /></label>}
          {modo !== "redefinir" && <label>E-mail<input type="email" name="email" autoComplete="email" placeholder="voce@empresa.com.br" required /></label>}
          {modo !== "recuperar" && <label>Senha<input type="password" name="password" minLength={8} autoComplete={modo === "entrar" ? "current-password" : "new-password"} placeholder="Mínimo de 8 caracteres" required /></label>}
          {modo === "redefinir" && <label>Repita a senha<input type="password" name="repeat" autoComplete="new-password" minLength={8} required /></label>}
          {modo === "entrar" && <div className="vr-auth-secondary"><a href="/acesso?modo=recuperar">Esqueceu a senha?</a></div>}
          <button className="vr-submit" disabled={busy} aria-busy={busy}>{busy ? "Aguarde…" : labels[modo]}</button>
          {message && <p className="vr-auth-alert" role={errorMessage ? "alert" : "status"} data-error={errorMessage}>{message}</p>}
        </form> : <p className="vr-auth-alert" role="alert">Banco indisponível. Tente novamente em instantes.</p>}
      </div>
      <footer className="vr-auth-footer">Ao utilizar a Vitrina você concorda com os <a href="/termos">Termos de uso</a> e com a <a href="/privacidade">Política de privacidade</a>.</footer>
    </section>
  </main>;
}
