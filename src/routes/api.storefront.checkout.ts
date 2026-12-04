import { createFileRoute } from "@tanstack/react-router";
import { adminDb } from "../lib/asaas.server";
import { embeddedPixStatus } from "../features/storefront-checkout/embedded-pix.server";
import { handleStorefrontCheckout } from "../features/storefront-checkout/checkout-flow.server";

export const Route=createFileRoute("/api/storefront/checkout")({
  server:{handlers:{
    GET:async({request})=>embeddedPixStatus(adminDb(),request),
    POST:async({request})=>handleStorefrontCheckout(request),
  }},
});
