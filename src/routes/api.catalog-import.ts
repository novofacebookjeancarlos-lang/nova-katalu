import { createFileRoute } from "@tanstack/react-router";
import { importRequest } from "../lib/catalog-import/import.server";
import type { ImportBucket } from "../lib/catalog-import/temporary";
export const Route = createFileRoute("/api/catalog-import")({
  server: { handlers: { POST: async ({ request }) => {
    let bucket: ImportBucket | undefined;
    try {
      const { env } = await import("cloudflare:workers");
      bucket = (env as { IMPORT_TEMP?: ImportBucket }).IMPORT_TEMP;
    } catch { /* local development without a binding fails closed */ }
    return importRequest(request, bucket);
  } } },
});
