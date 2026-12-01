import { createFileRoute } from "@tanstack/react-router";
import { Access, modes } from "../features/auth";

export const Route = createFileRoute("/acesso")({
  ssr:false,
  validateSearch:(search:Record<string,unknown>) => ({ modo:modes.find(mode => mode === search.modo) ?? "entrar" }),
  component:AccessRoute,
});

function AccessRoute() {
  const { modo } = Route.useSearch();
  return <Access key={modo} modo={modo} />;
}
