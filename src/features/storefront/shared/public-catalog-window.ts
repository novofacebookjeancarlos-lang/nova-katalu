import type { Catalog } from "../../../lib/catalog";
import { publicDb } from "../../../lib/supabase";

export const publicCatalogPageSize = 48;
export const isCatalogUuid = (value: string) => /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);
export type PublicCatalogWindow = Catalog & { categories?: string[]; hasMore?: boolean; requestedProduct?:string; checkout_delivery_mode?: "payment_only" | "payment_and_shipping" | "whatsapp" | null };
// Only the public purchase experience changes. Never change the stored commercial plan.
export function publicPurchaseWindow(value: PublicCatalogWindow | null): PublicCatalogWindow | null {
  if (value?.sales_mode === "storefront" && value.checkout_delivery_mode === "whatsapp") return { ...value, sales_mode: "catalog" };
  return value;
}
type CatalogFilter = {
  page_offset?: number; category_name?: string; phrase?: string;
  product_ref?: string; variant_refs?: string[]; product_refs?: string[];
};

export async function readPublicCatalogWindow(slug: string, filters: CatalogFilter = {}, signal?: AbortSignal) {
  const db = publicDb();
  if (!db) return null;
  const query = db.rpc("public_catalog_window", { shop_slug: slug, ...filters });
  const { data, error } = await (signal ? query.abortSignal(signal) : query);
  // A deployment can briefly precede the Supabase schema cache refresh.
  if (error?.code === "PGRST202") {
    const legacy = db.rpc("public_catalog", { shop_slug: slug });
    const result = await (signal ? legacy.abortSignal(signal) : legacy);
    if (result.error) throw result.error;
    return publicPurchaseWindow(result.data as PublicCatalogWindow | null);
  }
  if (error) throw error;
  return publicPurchaseWindow(data as PublicCatalogWindow | null);
}
