import { createFileRoute } from "@tanstack/react-router";
import { getMedia, postMedia } from "../features/commerce/media-service.server";

export const Route = createFileRoute("/api/media")({
  server:{handlers:{
    GET:({request})=>getMedia(request),
    POST:({request})=>postMedia(request),
  }},
});
