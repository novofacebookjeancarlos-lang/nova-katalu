import {createFileRoute} from "@tanstack/react-router";
import {handlePublicCheckoutStatus} from "../features/storefront-checkout/status.server";

export const Route=createFileRoute("/api/storefront/status")({
  server:{handlers:{GET:({request})=>handlePublicCheckoutStatus(request)}},
});
