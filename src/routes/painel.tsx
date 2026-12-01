import { createFileRoute } from "@tanstack/react-router";
import { ArrowRight, Store } from "lucide-react";
import { Merchant } from "../components/merchant";
import { Workspace, sections, type Section } from "../components/merchant/navigation";
import { useSession } from "../lib/session";
import "../components/merchant/workspace.css";
import "../styles/remote-workspace.css";
import "../styles/remote-merchant-components.css";

export const Route = createFileRoute("/painel")({
  component: Panel,
  ssr: false,
  validateSearch: (search: Record<string, unknown>): { secao?: Section; novo?: boolean } => ({
    secao: sections.find(item => item.id === search.secao)?.id,
    novo: search.novo === true ? true : undefined,
  }),
});

function Panel() {
  const { db, session } = useSession();
  const { secao = "visao-geral", novo } = Route.useSearch();
  if (session && db) return <Merchant db={db} user={session.user.id} section={secao} newProduct={!!novo} />;
  return <Workspace section="visao-geral">
    <div className="kat-content-inner">
      {db && session === undefined ? <p role="status">Carregando sessão…</p> :
        <section className="kat-access card">
          <div className="kat-access-icon"><Store aria-hidden="true" /></div>
          <h1>{db ? "Acesse seu painel" : "Banco indisponível"}</h1>
          <p>{db ? "Entre para gerenciar produtos, estoque e pedidos da sua loja." : "Tente novamente em instantes."}</p>
          {db && <div className="row">
            <a className="button kat-action" href="/acesso">Entrar <ArrowRight aria-hidden="true" /></a>
            <a className="kat-outline" href="/acesso?modo=cadastro">Criar conta</a>
          </div>}
        </section>}
    </div>
  </Workspace>;
}
