import { createFileRoute } from "@tanstack/react-router";
import { Merchant } from "../components/merchant";
import { useSession } from "../lib/session";
export const Route = createFileRoute("/painel")({ component: Panel, ssr:false });

function Panel() {
  const {db,session} = useSession();
  return <div className="workspace">
    <nav className="workspace-nav" aria-label="Painel">
      <a className="wordmark" href="/">Vitrina</a>
      <a href="/painel" aria-current="page">Minha loja</a>
      <a href="/checkout">Assinatura</a>
      <a href="/conta">Minha conta</a>
      {session && <button type="button" onClick={() => void db?.auth.signOut()}>Sair</button>}
    </nav>
    <main className="workspace-main">
      <h1>Painel do lojista</h1>
      {!db ? <p>Banco indisponível.</p> : session === undefined ? <p role="status">Carregando sessão…</p> :
        session ? <Merchant db={db} user={session.user.id} /> : <p><a href="/acesso">Entrar</a> ou <a href="/acesso?modo=cadastro">criar conta</a>.</p>}
    </main>
  </div>;
}
