import { createFileRoute } from "@tanstack/react-router";
import { Control, type ControlSection } from "../features/control";

export const Route = createFileRoute("/control")({
  ssr: false,
  validateSearch: (search: Record<string, unknown>): { secao?: ControlSection } => ({
    secao: search.secao === "lojas" || search.secao === "cobrancas" || search.secao === "auditoria" || search.secao === "componentes" || search.secao === "beta" ? search.secao : undefined,
  }),
  component: ControlRoute,
});

function ControlRoute() {
  const { secao = "resumo" } = Route.useSearch();
  return <Control section={secao} />;
}
