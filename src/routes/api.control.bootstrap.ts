import { createFileRoute } from "@tanstack/react-router";
import { bootstrapControl } from "../features/control/bootstrap-handler.server";
export const Route = createFileRoute("/api/control/bootstrap")({
 server: {handlers:{POST:({request})=>bootstrapControl(request)}},
});
