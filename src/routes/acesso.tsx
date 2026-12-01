import { BrandLink } from "../components/brand-link";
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
  useEffect(() => {
    if (session && !recovery && modo === "entrar") window.location.replace("/painel");
  },[session,recovery,modo]);

  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!db) return;
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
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
        const {data,error} = await db.auth.signUp({email,password,options:{emailRedirectTo:`${origin}/painel`}});
        if (error) throw error;
        if (data.session) window.location.replace("/painel");
        else setMessage("Enviamos um link de confirmação. Abra o e-mail para continuar.");
      } else {
        const {error} = await db.auth.signInWithPassword({email,password});
        if (error) throw error;
        window.location.replace("/painel");
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Tente novamente.");
    } finally {setBusy(false);}
  }

  return <main className="shell auth-shell"><BrandLink /><h1>{labels[modo]}</h1>
    {db ? <form className="card" onSubmit={submit}>
      {modo !== "redefinir" && <label>E-mail<input type="email" name="email" autoComplete="email" required /></label>}
      {modo !== "recuperar" && <label>Senha<input type="password" name="password" minLength={8} autoComplete={modo==="entrar"?"current-password":"new-password"} required /></label>}
      {modo === "redefinir" && <label>Repita a senha<input type="password" name="repeat" autoComplete="new-password" required /></label>}
      <button disabled={busy}>{busy?"Aguarde…":labels[modo]}</button>
      <p role="status">{message}</p>
    </form> : <p>Banco indisponível.</p>}
    <nav className="row" aria-label="Opções de acesso"><a href="/acesso">Entrar</a><a href="/acesso?modo=cadastro">Criar conta</a><a href="/acesso?modo=recuperar">Esqueci a senha</a></nav>
  </main>;
}
