import { createFileRoute } from "@tanstack/react-router";
import { FirstCatalog } from "../features/onboarding/first-catalog";
import "../features/auth/access.css";

export const Route = createFileRoute("/onboarding")({
  headers: () => ({"X-Robots-Tag":"noindex, nofollow"}),
  head: () => ({meta:[{name:"robots",content:"noindex, nofollow"}]}),
  ssr: false,
  component: FirstCatalog,
});
