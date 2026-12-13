import { createFileRoute } from "@tanstack/react-router";
import { resalePost } from "../features/resale/api.server.ts";

export const Route = createFileRoute("/api/revenda")({
  server: {handlers:{POST:({request})=>resalePost(request)}},
});
