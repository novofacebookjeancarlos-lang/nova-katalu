import type {MarketplaceAdapter} from "./contract.ts";
import type {MarketplaceRefresh} from "./composition.server.ts";
export type MarketplaceRegistration=Readonly<{adapter:MarketplaceAdapter;refresh:MarketplaceRefresh;
  enabledFlag:string;modeFlag:string;sandboxReady:boolean}>;
/** Deliberately empty until complete official documentation and authorized
 * sandbox credentials exist. No fake adapter or protocol stub in runtime. */
export const marketplaceRegistrations:readonly MarketplaceRegistration[]=Object.freeze([]);
