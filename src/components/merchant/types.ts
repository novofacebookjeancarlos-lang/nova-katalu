import type { Product } from "../../lib/catalog";

export type Category = { id: string; name: string };
export type MerchantProduct = Product & { price_cents: number; category_id: string | null; visible: boolean; cost_cents?: number | null; sku: string | null; barcode: string | null };
