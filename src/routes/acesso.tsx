import { useEffect } from "react";
import { decodeSelection, savePreview } from "../features/platform-subscription/personalized-pricing";
import { createFileRoute } from "@tanstack/react-router";
import { Access, modes } from "../features/auth";
import type { Mode } from "../features/auth/modes";
import { parsePlanId, type PlanId } from "../features/platform-subscription/plan-account";

export const Route = createFileRoute("/acesso")({
  headers: () => ({"X-Robots-Tag":"noindex, nofollow"}),
  head: () => ({meta:[{name:"robots",content:"noindex, nofollow"}]}),
  ssr: false,
  validateSearch: (search: Record<string, unknown>): { modo: Mode; plano?: PlanId; simulacao?: string; confirmacao?: "ok" | "reenviar" } => ({
    confirmacao: search.confirmacao === "ok" || search.confirmacao === "reenviar" ? search.confirmacao : undefined,
    modo: modes.find(mode => mode === search.modo) ?? "entrar",
    plano: parsePlanId(search.plano),
    simulacao: decodeSelection(search.simulacao) ? String(search.simulacao) : undefined,
  }),
  component: AccessRoute,
});

function AccessRoute() {
  const { modo, plano, simulacao, confirmacao } = Route.useSearch();
  useEffect(() => {
    const selection = decodeSelection(simulacao);
    if (selection) savePreview(selection);
  }, [simulacao]);
  return <Access key={`${modo}-${plano ?? ""}`} modo={modo} plano={plano} confirmacao={confirmacao} />;
}
