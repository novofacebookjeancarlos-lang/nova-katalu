import { createFileRoute } from "@tanstack/react-router";
import { integrationDisconnect } from "../features/commerce/integration-disconnect.server";
export const Route = createFileRoute("/api/integrations/disconnect")({ server: { handlers: { POST: ({request}) => integrationDisconnect(request) } } });
