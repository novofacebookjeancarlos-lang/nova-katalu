import { createFileRoute, Navigate } from "@tanstack/react-router";
import { Merchant } from "../components/merchant";
import { sections, type Section } from "../components/merchant/navigation";
import { legacyUpgrade, parseUpgrade } from "../features/platform-subscription/upgrade-catalog";
import type { UpgradeKind } from "../features/platform-subscription/upgrade-policy";
import { oauthFailure,type OAuthFailure } from "../features/commerce/oauth-feedback";
import {readBlingReturn,type BlingReturn} from "../features/erp-export/bling-return";
import { useSession } from "../lib/session";
import "../components/merchant/workspace.css";
import "../styles/remote-workspace.css";
import "../styles/remote-merchant-components.css";

export const Route = createFileRoute("/painel")({
  headers: () => ({"X-Robots-Tag":"noindex, nofollow"}),
  head: () => ({meta:[{name:"robots",content:"noindex, nofollow"}]}),
  component: Panel,
  ssr: false,
  validateSearch: (search: Record<string, unknown>): { secao?: Section; novo?: boolean; bling?: BlingReturn; conexao?: "ok"|"erro"; motivo?:OAuthFailure; upgrade?: UpgradeKind } => ({
    secao: legacyUpgrade(search.secao) ? "upgrades" : sections.find(item => item.id === search.secao)?.id,
    upgrade: legacyUpgrade(search.secao) ?? (search.secao==="upgrades" ? parseUpgrade(search.upgrade) : undefined),
    bling: readBlingReturn(new URLSearchParams({secao:String(search.secao??""),upgrade:String(search.upgrade??""),bling:String(search.bling??"")}).toString()),
    novo: search.novo === true ? true : undefined,
    conexao: search.conexao==="ok"||search.conexao==="erro"?search.conexao:undefined,
    motivo:search.conexao==="erro"?oauthFailure(search.motivo):undefined,
  }),
});

function Panel() {
  const { db, session } = useSession();
  const { secao = "visao-geral", novo, upgrade } = Route.useSearch();
  if (!db) return <main><p role="alert">Banco indisponível. Tente novamente em instantes.</p></main>;
  if (session === undefined) return <main><p role="status">Carregando sessão…</p></main>;
  if (!session) return <Navigate to="/acesso" search={{ modo: "entrar" }} replace />;
  return <Merchant db={db} user={session.user.id} section={secao} newProduct={!!novo} upgrade={upgrade} />;
}
