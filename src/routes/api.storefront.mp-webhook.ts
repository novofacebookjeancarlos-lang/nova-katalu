import {createFileRoute} from "@tanstack/react-router";
import {handleMpWebhook} from "../features/storefront-checkout/mp-webhook.server";

export const Route=createFileRoute("/api/storefront/mp-webhook")({
  server:{handlers:{POST:({request})=>handleMpWebhook(request)}},
});
