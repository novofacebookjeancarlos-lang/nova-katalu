import { createFileRoute } from "@tanstack/react-router";
import { adminDb, asaasEnvironment } from "../lib/asaas.server";
import { assertBillingEnvironment } from "../features/platform-subscription/billing-environment.server";
import { validHealthToken } from "../features/platform-subscription/health-token";

/** L0 barato: sem consulta; L1 profundo: autenticado e sob demanda. */
export const Route = createFileRoute("/api/health")({
  server: { handlers: { GET: async ({ request }) => {
    const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
    if (new URL(request.url).searchParams.get("deep") !== "1") {
      return Response.json({ status: "ok" }, { status: 200, headers });
    }
    if (!validHealthToken(request.headers.get("x-billing-job-token"), process.env.BILLING_JOB_TOKEN)) {
      return Response.json({ status: "unauthorized" }, { status: 401, headers });
    }
    try {
      const db = adminDb();
      await assertBillingEnvironment(db, asaasEnvironment());
      return Response.json({ status: "ok" }, { status: 200, headers });
    } catch {
      return Response.json({ status: "unavailable" }, { status: 503, headers });
    }
  } } },
});
