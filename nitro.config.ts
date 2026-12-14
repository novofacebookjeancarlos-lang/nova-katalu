import type { NitroConfig } from "nitro/types";

export default {
  plugins: ["./src/features/platform-subscription/billing-cron.server.ts",
    "./src/features/platform-subscription/mobile-import-queue.server.ts","./src/features/marketplace/marketplace-cron.server.ts"],
} satisfies NitroConfig;
