import {createFileRoute} from "@tanstack/react-router";
import {merchantIntegrationStatus} from "../features/commerce/integration-status.server.ts";

export const Route=createFileRoute("/api/integrations/status")({
 server:{handlers:{GET:({request})=>merchantIntegrationStatus(request)}},
});
