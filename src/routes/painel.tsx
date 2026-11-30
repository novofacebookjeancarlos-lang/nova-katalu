import { createFileRoute } from "@tanstack/react-router";
import { Merchant } from "../components/merchant";
import { useSession } from "../lib/session";
export const Route = createFileRoute("/painel")({ component: Panel, ssr:false });

function Panel() {
  const {db,session} = useSession();
  return <main className="shell"><nav className="row" aria-label="Painel">
    <a href="/">Início</a><a href="/checkout">Assinatura</a><a href="/conta">Minha conta</a>
    {session && <button onClick={() => void db?.auth.signOut()}>Sair</button>}
  </nav><h1>Painel do lojista</h1>
  {!db ? <p>Banco indisponível.</p> : session === undefined ? <p role="status">Carregando sessão…</p> :
    session ? <Merchant db={db} user={session.user.id} /> : <p><a href="/acesso">Entrar</a> ou <a href="/acesso?modo=cadastro">criar conta</a>.</p>}
  </main>;
}
