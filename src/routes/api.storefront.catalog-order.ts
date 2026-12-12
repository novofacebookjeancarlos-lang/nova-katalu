import { createFileRoute } from "@tanstack/react-router";
import { handleCatalogOrder } from "../features/storefront-checkout/catalog-order.server";

export const Route = createFileRoute("/api/storefront/catalog-order")({
  server: { handlers: { POST: ({ request }) => handleCatalogOrder(request) } },
});
