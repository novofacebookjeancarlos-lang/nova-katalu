export const layouts = ["colecao", "editorial", "grade", "lista", "atelier"] as const;
export type Layout = typeof layouts[number];
export type Theme = { name: string; segment?: string; font?: string; accent?: string; logo?: string; banner?: string; layout: Layout; whatsapp?: string };
export type Variant = { id: string; label: string; sku?: string | null; photo?: string | null; attributes?: Record<string, string>; stock: number; price_cents: number | null };
export type Product = { category?: string | null; id: string; name: string; description: string; price_cents: number; sale_price_cents?: number | null; photos: string[]; variants: Variant[] };
export type SalesMode = "catalog" | "storefront";
export type Catalog = { sales_mode?: SalesMode; id: string; slug: string; theme: Theme; products: Product[] };
export const defaultTheme: Theme = { name: "Casa Lume", segment: "Objetos para casa", font: "editorial", accent: "#3d5145", layout: "colecao" };
export const sample: Catalog = {
  id: "demo", slug: "demonstracao", theme: defaultTheme, products: [
    { id: "vaso", name: "Vaso Duna", description: "Cerâmica fosca em tom areia.", price_cents: 8900, photos: [], variants: [{ id: "vaso-p", label: "Areia", stock: 8, price_cents: null }] },
    { id: "bandeja", name: "Bandeja Horizonte", description: "Madeira clara com acabamento natural.", price_cents: 12900, photos: [], variants: [{ id: "bandeja-p", label: "Natural", stock: 4, price_cents: null }] },
    { id: "caneca", name: "Caneca Bruma", description: "Feita para os primeiros cafés do dia.", price_cents: 5900, photos: [], variants: [{ id: "caneca-p", label: "Creme", stock: 0, price_cents: null }] },
  ],
};
export function readableAccent(hex: string | undefined) {
  if (!hex || !/^#[0-9a-f]{6}$/i.test(hex)) return { bg: "#3d5145", fg: "#fff" };
  const channels = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(n => n <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4);
  const luminance = .2126 * channels[0]! + .7152 * channels[1]! + .0722 * channels[2]!;
  return { bg: hex, fg: luminance > .179 ? "#000" : "#fff" };
}
