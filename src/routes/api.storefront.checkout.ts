import { createFileRoute } from "@tanstack/react-router";
import { handleStorefrontCheckout, handleEmbeddedPixStatus } from "../features/storefront-checkout/checkout-flow.server";

export const Route=createFileRoute("/api/storefront/checkout")({
  server:{handlers:{
    GET:({request})=>handleEmbeddedPixStatus(request),
    POST:async({request})=>handleStorefrontCheckout(request),
  }},
});
