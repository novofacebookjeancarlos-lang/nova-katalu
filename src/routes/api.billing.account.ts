import { createFileRoute } from "@tanstack/react-router";
import { billingAccountGet, billingAccountPost } from "../features/platform-subscription/billing-account-api.server";

export const Route = createFileRoute("/api/billing/account")({
  server: { handlers: { GET: ({ request }) => billingAccountGet(request), POST: ({ request }) => billingAccountPost(request) } },
});
