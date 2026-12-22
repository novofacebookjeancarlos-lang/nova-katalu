import type { SupabaseClient } from "@supabase/supabase-js";
import type { MerchantProduct } from "./types";

export const merchantProductColumns = "id,category_id,subcategory_id,name,description,price_cents,sale_price_cents,cost_cents,photos,rail_views,visible,featured_launch,archived_at,sku,barcode,variants(id,label,stock,price_cents,bulk_regular_price_cents,photo,attributes,sku)";

/**
 * Read bounded windows of embedded variants. The inventory route uses 500-row
 * windows after the store-scoped RLS optimization; other routes keep 100.
 * If a busy database times out, retry only that window at half size.
 * Never return a silently truncated catalog.
 */
export async function loadMerchantProducts(db: SupabaseClient, shop: string, signal?: AbortSignal, preferredPageSize = 100) {
  const products: MerchantProduct[] = [];
  let pageSize = preferredPageSize === 500 ? 500 : 100;
  let offset = 0;
  for (;;) {
    const query = db.from("products")
      .select(merchantProductColumns)
      .eq("store_id", shop)
      .order("id")
      .range(offset, offset + pageSize - 1);
    const { data, error } = await (signal ? query.abortSignal(signal) : query);
    if (error) {
      const timedOut = error.code === "57014" ||
        /canceling statement due to statement timeout/i.test(error.message ?? "");
      if (timedOut && pageSize > 25) {
        pageSize = Math.max(25, Math.floor(pageSize / 2));
        continue;
      }
      return { data: null, error };
    }
    const rows = data ?? [];
    products.push(...rows);
    if (rows.length < pageSize) return { data: products, error: null };
    offset += rows.length;
  }
}

