import { createFileRoute } from "@tanstack/react-router";
import { FirstCatalog } from "../features/onboarding/first-catalog";
import "../features/auth/access.css";

export const Route = createFileRoute("/onboarding")({
  ssr: false,
  component: FirstCatalog,
});
