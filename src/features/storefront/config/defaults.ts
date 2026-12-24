import type { FooterSettings } from "./footer";
export const legacyLayoutIds = ["colecoes","classico","vitrine2"] as const;
export const premiumLayoutIds = ["premium-masculino","premium-showroom","premium-cosmeticos","premium-perfumaria"] as const;
export const storefrontIds = [...legacyLayoutIds,...premiumLayoutIds] as const;
export type LayoutId = typeof storefrontIds[number];
export const themeNames: Record<LayoutId, string> = { "premium-masculino": "Moda masculina", "premium-showroom": "Streetwear e futebol", "premium-cosmeticos": "Cosméticos", "premium-perfumaria": "Perfumaria", vitrine2: "Vitrine V2", colecoes: "Moda", classico: "Catálogo clássico" };
export function getThemeId(value: unknown): LayoutId {
  return storefrontIds.find(id => id === value) ?? "classico";
}

export type PurchaseMode = "whatsapp" | "both" | "bag" | "browse";
export type StorefrontSettings = {
  footer?: FooterSettings;
  purchaseMode?: PurchaseMode;
  showPrice?: boolean;
  showSearch?: boolean;
  showCategories?: boolean;
  showSoldOut?: boolean;
  showPromotion?: boolean;
  addLabel?: string;
  announcement?: string;
  pixPercent?: number;
  installments?: number;
  originPostalCode?: string;
  allowPickup?: boolean;
};
