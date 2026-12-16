import { AdminRoutePending } from "../components/merchant/navigation";
import { createFileRoute } from "@tanstack/react-router";
import { FirstCatalog } from "../features/onboarding/first-catalog";
import "../features/auth/access.css";

export const Route = createFileRoute("/onboarding")({
  pendingComponent:AdminRoutePending, pendingMs:0, pendingMinMs:0, ssr:false,
  component: FirstCatalog,
});
