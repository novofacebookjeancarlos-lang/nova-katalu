import type { SalesMode } from "../../../lib/catalog";
import type { StorefrontSettings } from "./defaults";

export function purchaseCapabilities(mode: SalesMode = "catalog", settings?: StorefrontSettings) {
  const online = mode === "storefront";
  const purchase = online ? "checkout" : settings?.purchaseMode ?? "both";
  const showBag = purchase === "checkout" || purchase === "bag" || purchase === "both";
  return {
    purchase,
    showPrice: online || settings?.showPrice !== false,
    showBag,
    showAddButton: showBag,
    showWhatsappButton: purchase === "whatsapp" || purchase === "both",
  };
}
