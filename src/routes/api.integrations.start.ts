import { createFileRoute } from "@tanstack/react-router";
import { integrationStart } from "../features/commerce/integration-start.server";
export const Route = createFileRoute("/api/integrations/start")({ server: { handlers: { POST: ({request}) => integrationStart(request) } } });
