import {createFileRoute} from "@tanstack/react-router";
import {commercialGet,commercialPost} from "../features/commercial-core/canonical-api.server.ts";

export const Route=createFileRoute("/api/commercial")({
 server:{handlers:{
  GET:({request})=>commercialGet(request),
  POST:({request})=>commercialPost(request),
 }},
});
