import { AdminRoutePending } from "../components/merchant/navigation";
import { createFileRoute } from "@tanstack/react-router";
import { Access, modes } from "../features/auth";
import type { Mode } from "../features/auth/modes";
import { type PlanId } from "../features/platform-subscription/plan-account";

export const Route = createFileRoute("/acesso")({
  pendingComponent:AdminRoutePending, pendingMs:0, pendingMinMs:0, ssr:false,
  validateSearch: (search: Record<string, unknown>): { modo: Mode; plano?: PlanId; confirmacao?: "ok" | "reenviar" } => ({
    confirmacao: search.confirmacao === "ok" || search.confirmacao === "reenviar" ? search.confirmacao : undefined,
    modo: (search.modo === "cadastro" ? "entrar" : modes.find(mode => mode === search.modo)) ?? "entrar",
    plano: undefined,
  }),
  component: AccessRoute,
});

function AccessRoute() {
  const { modo, plano, confirmacao } = Route.useSearch();
  return <Access key={`${modo}-${plano ?? ""}`} modo={modo} plano={plano} confirmacao={confirmacao} />;
}
