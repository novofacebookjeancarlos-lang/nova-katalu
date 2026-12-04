import { createFileRoute } from "@tanstack/react-router";
import { handleStorefrontReadiness } from "../features/storefront-checkout/readiness.server";

export const Route = createFileRoute("/api/storefront/readiness")({
  server:{handlers:{GET:({request})=>handleStorefrontReadiness(request)}},
});
