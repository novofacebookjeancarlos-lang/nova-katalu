import { createFileRoute } from "@tanstack/react-router";
import { readMedia, uploadMedia } from "../features/security-foundation/media-handler.server";

export const Route = createFileRoute("/api/media")({
  server: { handlers: {
    GET: ({ request }) => readMedia(request),
    POST: ({ request }) => uploadMedia(request),
  } },
});
