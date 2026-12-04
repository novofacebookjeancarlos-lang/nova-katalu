import { createFileRoute } from "@tanstack/react-router";
import { billingStart } from "../features/platform-subscription/billing-start-api.server";

export const Route = createFileRoute("/api/billing/start")({
  server: { handlers: { POST: ({ request }) => billingStart(request) } },
});
