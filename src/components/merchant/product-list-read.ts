import type { SupabaseClient } from "@supabase/supabase-js";
import type { MerchantProduct } from "./types";

export const merchantProductPageSize = 50;
const listColumns = "id,category_id,subcategory_id,name,price_cents,sale_price_cents,photos,visible,archived_at,sku,variants(stock,photo)";
export type ProductListRow = Pick<MerchantProduct, "id" | "category_id" | "subcategory_id" | "name" | "price_cents" | "sale_price_cents" | "photos" | "visible" | "archived_at" | "sku"> & {
  variants: Array<Pick<MerchantProduct["variants"][number], "stock" | "photo">>;
};
export type ProductFilters = { query: string; category: string; visibility: string; sort: string };
type ProductSelection = Pick<MerchantProduct, "id" | "name" | "price_cents">;

function productFilters(db: SupabaseClient, shop: string, filters: ProductFilters, columns: string) {
  const search = filters.query.trim();
  const select = search ? columns + ",matching_variants:variants()" : columns;
  let request = db.from("products").select(select).eq("store_id", shop);
  if (filters.category) request = request.eq("category_id", filters.category);
  if (filters.visibility === "archived") request = request.not("archived_at", "is", null);
  else {
    request = request.is("archived_at", null);
    if (filters.visibility) request = request.eq("visible", filters.visibility === "visible");
  }
  if (search) {
    const pattern = "%" + search.replace(/[\\%_]/g, "\\$&") + "%";
    const literal = JSON.stringify(pattern);
    request = request.ilike("matching_variants.sku", pattern)
      .or(`name.ilike.${literal},sku.ilike.${literal},barcode.ilike.${literal},matching_variants.not.is.null`);
  }
  return request.order(filters.sort === "price" ? "price_cents" : "name").order("id");
}

export async function readProductPage(db: SupabaseClient, shop: string, filters: ProductFilters, page: number, signal: AbortSignal) {
  const offset = (page - 1) * merchantProductPageSize;
  const result = await db.rpc("merchant_product_page", {
    shop, page_offset: offset, category: filters.category || null,
    visibility: filters.visibility, sort_by: filters.sort, phrase: filters.query.trim(),
  }).abortSignal(signal);
  const { data, error } = result.error?.code === "PGRST202"
    ? await productFilters(db, shop, filters, listColumns).range(offset, offset + merchantProductPageSize).abortSignal(signal)
    : result;
  if (error) throw error;
  const rows = (data ?? []) as unknown as ProductListRow[];
  return { rows: rows.slice(0, merchantProductPageSize), hasNext: rows.length > merchantProductPageSize };
}

export async function selectMatchingProducts(db: SupabaseClient, shop: string, filters: ProductFilters) {
  const ids: string[] = [];
  const size = 250;
  for (;;) {
    const { data, error } = await productFilters(db, shop, filters, "id").range(ids.length, ids.length + size - 1);
    if (error) throw error;
    const rows = (data ?? []) as unknown as { id: string }[];
    ids.push(...rows.map(row => row.id));
    if (rows.length < size) return ids;
  }
}

export async function readSelectedProducts(db: SupabaseClient, shop: string, selection: string[], archived=false) {
  const products: ProductSelection[] = [];
  for (let offset = 0; offset < selection.length; offset += 100) {
    let request=db.from("products").select("id,name,price_cents").eq("store_id",shop);
    request=archived?request.not("archived_at","is",null):request.is("archived_at",null);
    const {data,error}=await request.in("id",selection.slice(offset,offset+100));
    if (error) throw error;
    products.push(...(data ?? []));
  }
  if (products.length !== selection.length) throw new Error("A seleção mudou.");
  return products;
}
