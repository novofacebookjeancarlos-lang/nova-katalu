import { createFileRoute } from "@tanstack/react-router";
import { EmailLink } from "../features/auth/email-link";

export const Route = createFileRoute("/recuperar-senha")({
  ssr: false,
  head: () => ({ meta: [{ name: "robots", content: "noindex" }, { name: "referrer", content: "no-referrer" }] }),
  component: () => <EmailLink kind="recovery" />,
});
