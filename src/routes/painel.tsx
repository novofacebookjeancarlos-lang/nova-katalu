import { createFileRoute, Navigate } from "@tanstack/react-router";
import { Merchant } from "../components/merchant";
import { sections, type Section } from "../components/merchant/navigation";
import { useSession } from "../lib/session";
import "../components/merchant/workspace.css";
import "../styles/remote-workspace.css";
import "../styles/remote-merchant-components.css";

export const Route = createFileRoute("/painel")({
  component: Panel,
  ssr: false,
  validateSearch: (search: Record<string, unknown>): { secao?: Section; novo?: boolean; conexao?: "ok"|"erro" } => ({
    secao: sections.find(item => item.id === search.secao)?.id,
    novo: search.novo === true ? true : undefined,
    conexao: search.conexao==="ok"||search.conexao==="erro"?search.conexao:undefined,
  }),
});

function Panel() {
  const { db, session } = useSession();
  const { secao = "visao-geral", novo } = Route.useSearch();
  if (!db) return <main><p role="alert">Banco indisponível. Tente novamente em instantes.</p></main>;
  if (session === undefined) return <main><p role="status">Carregando sessão…</p></main>;
  if (!session) return <Navigate to="/acesso" search={{ modo: "entrar" }} replace />;
  return <Merchant db={db} user={session.user.id} section={secao} newProduct={!!novo} />;
}
