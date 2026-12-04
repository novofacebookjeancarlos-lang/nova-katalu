import { sanitizeReleaseInfo } from "../features/security-foundation/release-info";
import { createFileRoute } from "@tanstack/react-router";
import { adminDb, asaasEnvironment } from "../lib/asaas.server";
import { assertBillingEnvironment } from "../features/platform-subscription/billing-environment.server";

/** L0: leitura segura de disponibilidade sem expor dados, chaves ou usuários. */
export const Route = createFileRoute("/api/health")({
  server: { handlers: { GET: async () => {
    const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
    const release = sanitizeReleaseInfo({
      gitSha: import.meta.env.VITE_KATALU_BUILD_SHA,
      releaseId: import.meta.env.VITE_KATALU_RELEASE_ID,
      builtAt: import.meta.env.VITE_KATALU_BUILT_AT,
      artifactVersion: import.meta.env.VITE_KATALU_ARTIFACT_VERSION,
      schemaContract: import.meta.env.VITE_KATALU_SCHEMA_CONTRACT,
    });
    try {
      const db = adminDb();
      await assertBillingEnvironment(db, asaasEnvironment());
      return Response.json({ status: "ok", ...(release ? { release } : {}) }, { status: 200, headers });
    } catch {
      return Response.json({ status: "unavailable", ...(release ? { release } : {}) }, { status: 503, headers });
    }
  } } },
});
