import type { NitroConfig } from "nitro/types";

export default {
  plugins: ["./src/features/platform-subscription/billing-cron.server.ts"],
} satisfies NitroConfig;
