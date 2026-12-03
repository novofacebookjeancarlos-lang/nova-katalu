import type { NitroConfig } from "nitro/types";

export default {
  plugins: ["./src/features/platform-subscription/billing-cron.server.ts", "./src/features/catalog-import/cleanup-cron.server.ts"],
  cloudflare: { wrangler: { r2_buckets: [{ binding: "IMPORT_TEMP", bucket_name: "nova-katalu-import-temp" }], triggers: { crons: ["*/15 * * * *", "*/5 * * * *"] } } },
} satisfies NitroConfig;
