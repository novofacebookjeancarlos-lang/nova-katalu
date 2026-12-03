import type { FooterSettings } from "./footer";
export const storefrontIds = ["geral", "colecoes", "fitness", "sneakers", "rituais", "classico"] as const;
export type LayoutId = typeof storefrontIds[number];

export const themeNames: Record<LayoutId, string> = {
  geral: "Geral", colecoes: "Moda", fitness: "Fitness", sneakers: "Tênis", rituais: "Beleza", classico: "Catálogo clássico",
};

export function getThemeId(value: unknown): LayoutId {
  return storefrontIds.find(id => id === value) ?? "geral";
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
