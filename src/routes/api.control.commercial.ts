import {createFileRoute} from "@tanstack/react-router";
import {commercialControl} from "../features/commercial-core/canonical-api.server.ts";

export const Route=createFileRoute("/api/control/commercial")({
 server:{handlers:{
  GET:({request})=>commercialControl(request),
  POST:({request})=>commercialControl(request),
 }},
});
