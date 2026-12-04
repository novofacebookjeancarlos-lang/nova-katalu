import { createFileRoute } from "@tanstack/react-router";
import { billingReconcile } from "../features/platform-subscription/billing-reconcile-api.server";

export const Route = createFileRoute("/api/billing/reconcile")({
  server: { handlers: { POST: ({ request }) => billingReconcile(request) } },
});
