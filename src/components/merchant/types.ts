import type { Product } from "../../lib/catalog";

export type Category = { id: string; name: string; photo?:string|null };
export type MerchantProduct = Product & { archived_at?:string|null; price_cents: number; category_id: string | null; visible: boolean; featured_launch: boolean; cost_cents?: number | null; sku: string | null; barcode: string | null };
