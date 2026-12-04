import { readBoundedJson, RequestBodyTooLarge } from "../lib/bounded-json.server";
import { observeOperation } from "../features/control/operation-outcomes.server";
import { createFileRoute } from "@tanstack/react-router";
import { receiveAsaasWebhook } from "../features/platform-subscription/asaas-webhook-contract.ts";
import { processAsaasEvent } from "../features/platform-subscription/asaas-event-processing.server.ts";

export const Route = createFileRoute("/api/billing/webhook")({
  server: { handlers: { POST: async ({ request }) =>
    observeOperation("asaas_webhook", () => receiveAsaasWebhook(
      request, process.env.ASAAS_WEBHOOK_TOKEN ?? "", readBoundedJson, processAsaasEvent,
      error => error instanceof RequestBodyTooLarge,
    ))
  } },
});
