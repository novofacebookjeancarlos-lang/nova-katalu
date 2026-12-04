import { createFileRoute } from "@tanstack/react-router";
import { handleShippingQuote } from "../features/storefront-checkout/quote-flow.server";

export const Route=createFileRoute("/api/storefront/quote")({
  server:{handlers:{POST:({request})=>handleShippingQuote(request)}},
});
