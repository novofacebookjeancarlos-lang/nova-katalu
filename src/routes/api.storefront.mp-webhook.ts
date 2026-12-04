import {createFileRoute} from "@tanstack/react-router";
import {adminDb} from "../lib/asaas.server";
import {receiveMercadoPagoWebhook} from "../features/storefront-checkout/mp-inbox.server";

/**
 * No provider HTTP/settlement is allowed in this request.
 * A valid signed payment notification is acknowledged only after durable DB enqueue.
 */
export const Route=createFileRoute("/api/storefront/mp-webhook")({
  server:{handlers:{POST:async({request})=>
    receiveMercadoPagoWebhook(adminDb(),request),
  }},
});
