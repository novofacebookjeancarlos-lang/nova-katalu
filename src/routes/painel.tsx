import { createFileRoute } from "@tanstack/react-router";
import { ArrowRight, CreditCard, LayoutDashboard, LogOut, Store, UserRound } from "lucide-react";
import { Merchant } from "../components/merchant";
import { brand } from "../lib/brand";
import { useSession } from "../lib/session";

export const Route = createFileRoute("/painel")({ component: Panel, ssr: false });

function Panel() {
  const { db, session } = useSession();
  return <div className="kat-workspace">
    <aside className="kat-sidebar">
      <a className="kat-brand" href="/"><Store aria-hidden="true" />{brand.name}</a>
      <nav aria-label="Painel">
        <a href="/painel" aria-current="page"><LayoutDashboard aria-hidden="true" />Minha loja</a>
        <a href="/checkout"><CreditCard aria-hidden="true" />Assinatura</a>
        <a href="/conta"><UserRound aria-hidden="true" />Minha conta</a>
        {session && <button type="button" onClick={() => void db?.auth.signOut()}><LogOut aria-hidden="true" />Sair</button>}
      </nav>
    </aside>
    <main className="kat-content">
      <header className="kat-topbar"><span>Área do lojista / Minha loja</span><a href="/loja/demonstracao">Ver catálogo de exemplo</a></header>
      <div className="kat-content-inner">
        <h1>Minha loja</h1>
        {session && db ? <Merchant db={db} user={session.user.id} /> :
          db && session === undefined ? <p role="status">Carregando sessão…</p> :
          <section className="kat-access card">
            <div className="kat-access-copy">
              <div className="kat-access-icon"><Store aria-hidden="true" /></div>
              <h2>{db ? "Acesse seu painel" : "Banco indisponível"}</h2>
              <p>{db ? "Entre para gerenciar produtos, estoque e pedidos da sua loja." : "Tente novamente em instantes."}</p>
              {db && <div className="row">
                <a className="button kat-action" href="/acesso">Entrar <ArrowRight aria-hidden="true" /></a>
                <a className="kat-outline" href="/acesso?modo=cadastro">Criar conta</a>
              </div>}
            </div>
          </section>}
      </div>
    </main>
  </div>;
}
