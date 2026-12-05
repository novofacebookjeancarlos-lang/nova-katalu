import { createFileRoute } from "@tanstack/react-router";
import { Access, modes } from "../features/auth";
import type { Mode } from "../features/auth/modes";
import { parsePlanId, type PlanId } from "../features/platform-subscription/plan-account";

export const Route = createFileRoute("/acesso")({
  ssr: false,
  validateSearch: (search: Record<string, unknown>): { modo: Mode; plano?: PlanId; confirmacao?: "ok" | "reenviar" } => ({
    confirmacao: search.confirmacao === "ok" || search.confirmacao === "reenviar" ? search.confirmacao : undefined,
    modo: modes.find(mode => mode === search.modo) ?? "entrar",
    plano: parsePlanId(search.plano),
  }),
  component: AccessRoute,
});

function AccessRoute() {
  const { modo, plano, confirmacao } = Route.useSearch();
  return <Access key={`${modo}-${plano ?? ""}`} modo={modo} plano={plano} confirmacao={confirmacao} />;
}
