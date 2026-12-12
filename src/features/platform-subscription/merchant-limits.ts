export type MerchantLimits = { maxProducts: number | null; maxPhotos: number; productCount: number };
export function countDistinctPhotos(photos: readonly string[], variants: readonly {photo?: string | null}[] = []): number {
  return new Set([...photos,...variants.map(v=>v.photo ?? "")].map(v=>v.trim()).filter(Boolean)).size;
}
export function isMerchantLimits(value: unknown): value is MerchantLimits {
  if(!value || typeof value !== "object") return false;
  const x=value as MerchantLimits;
  return (x.maxProducts===null || (Number.isInteger(x.maxProducts)&&x.maxProducts>0)) &&
    Number.isInteger(x.maxPhotos)&&x.maxPhotos>0 && Number.isInteger(x.productCount)&&x.productCount>=0;
}
