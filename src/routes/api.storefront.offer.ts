import { createFileRoute } from "@tanstack/react-router";
import { handlePublicStoreOffer } from "../features/storefront-checkout/offer.server";

export const Route = createFileRoute("/api/storefront/offer")({
  server: { handlers: { GET: ({ request }) => handlePublicStoreOffer(request) } },
});
