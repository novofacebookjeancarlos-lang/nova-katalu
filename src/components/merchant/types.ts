import type { Product } from "../../lib/catalog";

export type Category = { id: string; name: string; photo?:string|null };
export type MerchantProduct = Product & { archived_at?:string|null; price_cents: number; category_id: string | null; product_category_links?: {category_id:string}[]; visible: boolean; cost_cents?: number | null; sku: string | null; barcode: string | null };

export function merchantCategoryIds(product:MerchantProduct):string[]{
 const linked=product.product_category_links?.map(item=>item.category_id);
 if(!linked)return product.category_id?[product.category_id]:[];
 return [...new Set([...(product.category_id&&linked.includes(product.category_id)?[product.category_id]:[]),...linked])];
}
