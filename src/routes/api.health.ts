import { createFileRoute } from "@tanstack/react-router";
import { adminDb, asaasEnvironment } from "../lib/asaas.server";
import { assertBillingEnvironment } from "../features/platform-subscription/billing-environment.server";

/** L0: leitura segura de disponibilidade sem expor dados, chaves ou usuários. */
export const Route = createFileRoute("/api/health")({
  server: { handlers: { GET: async () => {
    const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
    try {
      const db = adminDb();
      await assertBillingEnvironment(db, asaasEnvironment());
      return Response.json({ status: "ok" }, { status: 200, headers });
    } catch {
      return Response.json({ status: "unavailable" }, { status: 503, headers });
    }
  } } },
});
