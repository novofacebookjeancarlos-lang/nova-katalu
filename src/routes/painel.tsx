import { createFileRoute, Navigate } from "@tanstack/react-router";
import { Merchant } from "../components/merchant";
import { sections, type Section } from "../components/merchant/navigation";
import { legacyUpgrade, parseUpgrade } from "../features/platform-subscription/upgrade-catalog";
import type { UpgradeKind } from "../features/platform-subscription/upgrade-policy";
import { oauthFailure,type OAuthFailure } from "../features/commerce/oauth-feedback";
import {readBlingReturn,type BlingReturn} from "../features/erp-export/bling-return";
import {isSectionVisible} from "../components/merchant/navigation-model";
import {isFeatureVisible} from "../lib/product-scope";
import { useSession } from "../lib/session";
import "../components/merchant/workspace.css";


export const Route = createFileRoute("/painel")({
  component: Panel,
  ssr: false,
  validateSearch: (search: Record<string, unknown>): { secao?: Section; novo?: boolean; bling?: BlingReturn; conexao?: "ok"|"erro"|"pendente"; motivo?:OAuthFailure; upgrade?: UpgradeKind } => {
    const upgrade = legacyUpgrade(search.secao) ?? (search.secao==="upgrades" ? parseUpgrade(search.upgrade) : undefined);
    const requested = upgrade === "domain" ? "dominio" : legacyUpgrade(search.secao) ? "upgrades" : sections.find(item => item.id === search.secao)?.id;
    const blocked = (requested && !isSectionVisible(requested)) || (upgrade && !isFeatureVisible(upgrade));
    return {
    secao: blocked ? "visao-geral" : requested,
    upgrade: blocked || requested === "dominio" ? undefined : upgrade,
    bling: isFeatureVisible("bling") ? readBlingReturn(new URLSearchParams({secao:String(search.secao??""),upgrade:String(search.upgrade??""),bling:String(search.bling??"")}).toString()) : undefined,
    novo: search.novo === true ? true : undefined,
    conexao: search.conexao==="ok"||search.conexao==="erro"||search.conexao==="pendente"?search.conexao:undefined,
    motivo:search.conexao==="erro"?oauthFailure(search.motivo):undefined,
    };
  },
});

function Panel() {
  // Merchant verifies account, ownership and entitlement in one periodic RPC.
  const { db, session } = useSession(false);
  const { secao = "visao-geral", novo, upgrade } = Route.useSearch();
  if (!db) return <main><p role="alert">Banco indisponível. Tente novamente em instantes.</p></main>;
  if (session === undefined) return <main><p role="status">Carregando sessão…</p></main>;
  if (!session) return <Navigate to="/acesso" search={{ modo: "entrar" }} replace />;
  return <Merchant key={session.user.id} db={db} user={session.user.id} section={secao} newProduct={!!novo} upgrade={upgrade} />;
}
