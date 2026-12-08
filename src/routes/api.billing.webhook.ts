import { readBoundedJson, RequestBodyTooLarge } from "../lib/bounded-json.server";
import { observeOperation } from "../features/control/operation-outcomes.server";
import { createFileRoute } from "@tanstack/react-router";
import { receiveAsaasWebhook } from "../features/platform-subscription/asaas-webhook-contract.ts";
import { acceptAsaasEvent } from "../features/platform-subscription/billing-durable-queue.server.ts";

import { webhookFailureReporter } from "../features/platform-subscription/billing-diagnostics.ts";

export const Route = createFileRoute("/api/billing/webhook")({
  server: { handlers: { POST: async ({ request }) =>
    observeOperation("asaas_webhook", () => receiveAsaasWebhook(
      request, process.env.ASAAS_WEBHOOK_TOKEN ?? "", readBoundedJson, event=>acceptAsaasEvent(event, schedulePaymentDrain),
      error => error instanceof RequestBodyTooLarge, webhookFailureReporter(),
    ))
  } },
});

async function schedulePaymentDrain(run:()=>Promise<void>) {
  const { waitUntil } = await import("cloudflare:workers");
  waitUntil(run());
}
