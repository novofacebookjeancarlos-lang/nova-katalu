import { useEffect } from "react";
import { decodeSelection, personalizedPreviewEnabled, savePreview } from "../features/platform-subscription/personalized-pricing";
import { createFileRoute } from "@tanstack/react-router";
import { Access, modes } from "../features/auth";
import type { Mode } from "../features/auth/modes";
import { parsePlanId, type PlanId } from "../features/platform-subscription/plan-account";

export const Route = createFileRoute("/acesso")({
  ssr: false,
  validateSearch: (search: Record<string, unknown>): { modo: Mode; plano?: PlanId; simulacao?: string } => ({
    modo: modes.find(mode => mode === search.modo) ?? "entrar",
    plano: parsePlanId(search.plano),
    simulacao: personalizedPreviewEnabled && decodeSelection(search.simulacao) ? String(search.simulacao) : undefined,
  }),
  component: AccessRoute,
});

function AccessRoute() {
  const { modo, plano, simulacao } = Route.useSearch();
  useEffect(() => {
    const selection = decodeSelection(simulacao);
    if (personalizedPreviewEnabled && selection) savePreview(selection);
  }, [simulacao]);
  return <Access key={`${modo}-${plano ?? ""}`} modo={modo} plano={plano} />;
}
