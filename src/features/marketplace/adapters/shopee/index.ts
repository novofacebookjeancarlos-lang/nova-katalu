import { unavailableAdapter, type AdapterRegistration } from "../../adapter-availability.ts";

/** No official API reference accessible; no guessed endpoints or signatures. */
export const shopeeRegistration: AdapterRegistration = Object.freeze({
  adapter: unavailableAdapter("shopee"),
  enabledFlag: "SHOPEE_ENABLED",
  modeFlag: "SHOPEE_MODE",
  status: "not_homologated",
  sandboxReady: false,
});
