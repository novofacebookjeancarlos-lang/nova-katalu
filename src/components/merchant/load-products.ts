import type { SupabaseClient } from "@supabase/supabase-js";
import type { MerchantProduct } from "./types";

export const merchantProductColumns = "id,category_id,name,description,price_cents,sale_price_cents,cost_cents,photos,visible,featured_launch,archived_at,sku,barcode,variants(id,label,stock,price_cents,bulk_regular_price_cents,photo,attributes,sku)";

/**
 * A single 500-product REST request with embedded variants can exceed the
 * 8-second Supabase authenticated statement timeout (merchant stores may have
 * thousands of variants). Preserve the full result and stable ID order, but
 * read smaller windows. If a busy database times out, retry just that window
 * at half size; never silently return a partial catalog.
 */
export async function loadMerchantProducts(db: SupabaseClient, shop: string, signal?: AbortSignal) {
  const products: MerchantProduct[] = [];
  let pageSize = 100;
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
