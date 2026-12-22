import type { RailViewSet } from "./rail-view-metadata";
import type { StorePalette } from "../features/storefront/config/palette";
import type { LayoutSettings } from "../features/storefront/config/layout-settings";
import type { LayoutId, StorefrontSettings } from "../features/storefront/config/defaults";

export type Theme = { name: string; segment?: string; headline?: string; font?: string; radius?: "sm" | "md" | "lg"; buttonStyle?: "solid" | "outline"; accent?: string; palette?: StorePalette; logo?: string; banner?: string; banners?: string[]; layoutId: LayoutId; settings?: StorefrontSettings; settingsByLayout?: Partial<Record<LayoutId, LayoutSettings>>; whatsapp?: string };
export type Variant = { id: string; label: string; sku?: string | null; photo?: string | null; attributes?: Record<string, string>; stock: number; price_cents: number | null; bulk_regular_price_cents?: number | null };
export type PublicSubcategory = { id: string; name: string; category: string };
export type Product = { category?: string | null; subcategory_id?: string | null; subcategory?: string | null; featured_launch?: boolean; id: string; name: string; description: string; price_cents?: number; sale_price_cents?: number | null; photos: string[]; rail_views?: RailViewSet[]; variants: Variant[] };
export type SalesMode = "catalog" | "storefront";
export type Catalog = { google_site_verification?: string | null; sales_mode?: SalesMode; id: string; slug: string; theme: Theme; products: Product[]; categoryPhotos?:Record<string,string>; categories?:string[]; subcategories?:PublicSubcategory[]; launchProducts?:Product[]; premiumHomeProducts?:Product[] };
export const defaultTheme: Theme = { name: "Minha loja", font: "moderno", accent: "#3d5145", layoutId: "classico" };
export function readableAccent(hex: string | undefined) {
  if (!hex || !/^#[0-9a-f]{6}$/i.test(hex)) return { bg: "#3d5145", fg: "#fff" };
  const channels = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(n => n <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4);
  const luminance = .2126 * channels[0]! + .7152 * channels[1]! + .0722 * channels[2]!;
  return { bg: hex, fg: luminance > .179 ? "#000" : "#fff" };
}

