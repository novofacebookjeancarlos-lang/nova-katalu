import { createFileRoute } from "@tanstack/react-router";
import { Control, type ControlSection } from "../features/control";

export const Route = createFileRoute("/control")({
  headers: () => ({"X-Robots-Tag":"noindex, nofollow"}),
  head: () => ({meta:[{name:"robots",content:"noindex, nofollow"}]}),
  ssr: false,
  validateSearch: (search: Record<string, unknown>): { secao?: ControlSection; loja?: string } => ({
    loja: typeof search.loja === "string" && /^[a-z0-9-]{1,63}$/.test(search.loja) ? search.loja : undefined,
    secao: search.secao === "configuracoes" || search.secao === "operacao" || search.secao === "usuarios" || search.secao === "assinaturas" || search.secao === "seguranca" || search.secao === "ia" || search.secao === "uso" || search.secao === "lojas" || search.secao === "cobrancas" || search.secao === "auditoria" || search.secao === "componentes" ? search.secao : undefined,
  }),
  component: ControlRoute,
});

function ControlRoute() {
  const { secao = "resumo", loja } = Route.useSearch();
  return <Control section={secao} storeSlug={loja} />;
}
