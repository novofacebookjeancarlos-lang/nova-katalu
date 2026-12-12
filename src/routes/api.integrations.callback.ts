import { createFileRoute } from "@tanstack/react-router";
import { integrationCallback } from "../features/commerce/integration-callback.server";
import { retainOAuthCallback } from "../features/commerce/oauth-callback-runtime.server";
export const Route = createFileRoute("/api/integrations/callback")({ server: { handlers: { GET: ({request}) => retainOAuthCallback(()=>integrationCallback(request)) } } });
