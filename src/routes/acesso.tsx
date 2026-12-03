import { createFileRoute } from "@tanstack/react-router";
import { Access, modes } from "../features/auth";
import type { Mode } from "../features/auth/modes";
import { parsePlanId, type PlanId } from "../features/platform-subscription/plan-account";

export const Route = createFileRoute("/acesso")({
  headers: () => ({"X-Robots-Tag":"noindex, nofollow"}),
  head: () => ({meta:[{name:"robots",content:"noindex, nofollow"}]}),
  ssr: false,
  validateSearch: (search: Record<string, unknown>): { modo: Mode; plano?: PlanId } => ({
    modo: modes.find(mode => mode === search.modo) ?? "entrar",
    plano: parsePlanId(search.plano),
  }),
  component: AccessRoute,
});

function AccessRoute() {
  const { modo, plano } = Route.useSearch();
  return <Access key={`${modo}-${plano ?? ""}`} modo={modo} plano={plano} />;
}
