export const layouts = ["moda", "esporte", "beleza"] as const;
export type Layout = typeof layouts[number];
export type Theme = { name: string; segment?: string; font?: string; accent?: string; logo?: string; banner?: string; layout: Layout; whatsapp?: string };
export type Variant = { id: string; label: string; sku?: string | null; photo?: string | null; attributes?: Record<string, string>; stock: number; price_cents: number | null };
export type Product = { category?: string | null; id: string; name: string; description: string; price_cents: number; sale_price_cents?: number | null; photos: string[]; variants: Variant[] };
export type SalesMode = "catalog" | "storefront";
export type Catalog = { sales_mode?: SalesMode; id: string; slug: string; theme: Theme; products: Product[] };
export const layoutNames: Record<Layout, string> = { moda: "Moda", esporte: "Esporte", beleza: "Beleza" };

export function resolveLayout(layout: unknown): Layout {
  switch (layout) {
    case "esporte": case "grade": case "lista": return "esporte";
    case "beleza": case "editorial": return "beleza";
    default: return "moda";
  }
}

export const defaultTheme: Theme = { name: "Minha loja", font: "moderno", accent: "#3d5145", layout: "moda" };
export function readableAccent(hex: string | undefined) {
  if (!hex || !/^#[0-9a-f]{6}$/i.test(hex)) return { bg: "#3d5145", fg: "#fff" };
  const channels = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(n => n <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4);
  const luminance = .2126 * channels[0]! + .7152 * channels[1]! + .0722 * channels[2]!;
  return { bg: hex, fg: luminance > .179 ? "#000" : "#fff" };
}
