import { createFileRoute } from "@tanstack/react-router";
import { integrationCallback } from "../features/commerce/integration-callback.server";
export const Route = createFileRoute("/api/integrations/callback")({ server: { handlers: { GET: ({request}) => integrationCallback(request) } } });
