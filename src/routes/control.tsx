import { AdminRoutePending } from "../components/merchant/navigation";
import { createFileRoute } from "@tanstack/react-router";
import { Control, type ControlSection } from "../features/control";

import {isFeatureVisible} from "../lib/product-scope";

export const Route = createFileRoute("/control")({
  pendingComponent:AdminRoutePending, pendingMs:0, pendingMinMs:0, ssr:false,
  validateSearch: (search: Record<string, unknown>): { secao?: ControlSection; loja?: string } => ({
    loja: typeof search.loja === "string" && /^[a-z0-9-]{1,63}$/.test(search.loja) ? search.loja : undefined,
    secao: search.secao === "configuracoes" || search.secao === "operacao" || search.secao === "usuarios" || search.secao === "assinaturas" || search.secao === "seguranca" || (search.secao === "ia" && isFeatureVisible("ai")) || search.secao === "uso" || search.secao === "lojas" || search.secao === "cobrancas" || search.secao === "auditoria" || search.secao === "componentes" ? search.secao : undefined,
  }),
  component: ControlRoute,
});

function ControlRoute() {
  const { secao = "resumo", loja } = Route.useSearch();
  return <Control section={secao} storeSlug={loja} />;
}
