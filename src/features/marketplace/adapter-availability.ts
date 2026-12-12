import {MarketplaceFault,type MarketplaceChannel,type MarketplaceAdapter} from "./contract.ts";
import type {MarketplaceRegistration} from "./registry.server.ts";

export type DisabledMarketplaceRegistration=MarketplaceRegistration&Readonly<{status:"not_homologated";sandboxReady:false}>;
/** Shared unavailable descriptor; no API protocol or side effects. */
export function unavailableRegistration(channel:MarketplaceChannel,enabledFlag:string,modeFlag:string):DisabledMarketplaceRegistration{
  const adapter:MarketplaceAdapter=Object.freeze({
    channel,
    async verifyWebhook(){return null;},
    async fetchOrder(){throw new MarketplaceFault("UNSUPPORTED_OPERATION");},
    async execute(){throw new MarketplaceFault("UNSUPPORTED_OPERATION");},
  });
  return Object.freeze({adapter,enabledFlag,modeFlag,sandboxReady:false,status:"not_homologated",
    async refresh(){throw new MarketplaceFault("UNSUPPORTED_OPERATION");}});
}
