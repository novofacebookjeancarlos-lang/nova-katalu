import { createFileRoute } from "@tanstack/react-router";
import { readHealth } from "../features/security-foundation/health-handler.server";
export const Route = createFileRoute("/api/health")({
 server: {handlers:{GET:()=>readHealth()}},
});
