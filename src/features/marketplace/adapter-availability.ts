import { MarketplaceFault, type MarketplaceAdapter, type MarketplaceChannel,
  type MarketplaceEnvironment } from "./contract.ts";

export interface AdapterRegistration {
  readonly adapter: MarketplaceAdapter;
  readonly enabledFlag: string;
  readonly modeFlag: string;
  readonly status: "not_homologated" | "homologated";
  readonly sandboxReady: boolean;
}

export function unavailableAdapter(channel: MarketplaceChannel): MarketplaceAdapter {
  return Object.freeze({
    channel,
    async verifyWebhook() { return null; },
    async fetchOrder() { throw new MarketplaceFault("UNSUPPORTED_OPERATION"); },
    async execute() { throw new MarketplaceFault("UNSUPPORTED_OPERATION"); },
  });
}

/** Pure admission guard, not a production binding. No defaults to production.
 * A sandbox still requires documented protocol, approved test access and flag.
 * Production additionally requires real homologation and explicit authorization.
 */
export function selectAdapter(registration: AdapterRegistration,
  config: Readonly<Record<string, string | undefined>>,
  environment: MarketplaceEnvironment, productionAuthorized = false): MarketplaceAdapter | null {
  if (config[registration.enabledFlag] !== "true") return null;
  const mode = config[registration.modeFlag] ?? "sandbox";
  if (mode !== environment || !registration.sandboxReady) return null;
  if (environment === "production" &&
      (!productionAuthorized || registration.status !== "homologated")) return null;
  return registration.adapter;
}
