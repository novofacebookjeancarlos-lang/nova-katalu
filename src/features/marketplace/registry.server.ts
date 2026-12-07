import type {MarketplaceAdapter} from "./contract.ts";
import type {MarketplaceRefresh} from "./composition.server.ts";
import {shopeeRegistration} from "./adapters/shopee/index.ts";
import {tiktokShopRegistration} from "./adapters/tiktok_shop/index.ts";
export type MarketplaceRegistration=Readonly<{adapter:MarketplaceAdapter;refresh:MarketplaceRefresh;
  enabledFlag:string;modeFlag:string;sandboxReady:boolean}>;
/** One registry. Both entries fail closed before any database/provider IO.
 * Mercado Livre is not registered until its full official protocol is read. */
export const marketplaceRegistrations:readonly MarketplaceRegistration[]=Object.freeze([shopeeRegistration,tiktokShopRegistration]);
