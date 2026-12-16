import type { Product } from "../../lib/catalog";

export type Subcategory = { id: string; name: string; category_id: string };
export type Category = { id: string; name: string; photo?:string|null; subcategories?:Subcategory[] };
export type MerchantProduct = Product & { archived_at?:string|null; price_cents: number; category_id: string | null; subcategory_id?:string|null; visible: boolean; featured_launch: boolean; cost_cents?: number | null; sku: string | null; barcode: string | null };
