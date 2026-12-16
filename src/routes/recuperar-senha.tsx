import { AdminRoutePending } from "../components/merchant/navigation";
import { createFileRoute } from "@tanstack/react-router";
import { EmailLink } from "../features/auth/email-link";

export const Route = createFileRoute("/recuperar-senha")({
  pendingComponent:AdminRoutePending, pendingMs:0, pendingMinMs:0, ssr:false,
  head: () => ({ meta: [{ name: "robots", content: "noindex" }, { name: "referrer", content: "no-referrer" }] }),
  component: () => <EmailLink kind="recovery" />,
});
