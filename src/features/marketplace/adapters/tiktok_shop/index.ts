import { unavailableAdapter, type AdapterRegistration } from "../../adapter-availability.ts";

/** Full official protocol still inaccessible. Deliberately no network behavior. */
export const tiktokShopRegistration: AdapterRegistration = Object.freeze({
  adapter: unavailableAdapter("tiktok_shop"),
  enabledFlag: "TIKTOK_SHOP_ENABLED",
  modeFlag: "TIKTOK_SHOP_MODE",
  status: "not_homologated",
  sandboxReady: false,
});
