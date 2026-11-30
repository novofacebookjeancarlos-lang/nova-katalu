import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { browserDb } from "../lib/supabase";
import { Merchant } from "../components/merchant";
export const Route = createFileRoute("/painel")({ component: Panel, ssr: false });
function Panel() {
  const db = useMemo(browserDb, []);
  const [user, setUser] = useState<string>();
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (!db) return;
    const { data } = db.auth.onAuthStateChange((_event, session) => setUser(session?.user.id));
    return () => data.subscription.unsubscribe();
  }, [db]);
  async function login(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!db) return;
    const form = new FormData(e.currentTarget);
    const email = String(form.get("email")), password = String(form.get("password"));
    const result = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "register"
      ? await db.auth.signUp({ email, password }) : await db.auth.signInWithPassword({ email, password });
    setMessage(result.error?.message ?? "Confira seu e-mail se a confirmação for solicitada.");
  }
  return <main className="shell"><nav className="row"><a href="/">Início</a><a href="/checkout">Assinatura</a>{user && <button onClick={() => void db?.auth.signOut()}>Sair</button>}</nav><h1>Painel do lojista</h1>
    {db ? user ? <Merchant db={db} user={user} /> : <form className="card" onSubmit={login}><label>E-mail<input required type="email" name="email" /></label><label>Senha<input required minLength={8} type="password" name="password" /></label><div className="row"><button>Entrar</button><button value="register">Criar conta</button></div></form> : <p>O banco de teste ainda precisa ser conectado.</p>}
    <p role="status">{message}</p>
  </main>;
}
