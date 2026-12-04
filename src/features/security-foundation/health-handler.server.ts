import { sanitizeReleaseInfo } from "./release-info";
import { adminDb, asaasEnvironment } from "../../lib/asaas.server";
import { assertBillingEnvironment } from "../platform-subscription/billing-environment.server";

export async function readHealth():Promise<Response>{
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
}
