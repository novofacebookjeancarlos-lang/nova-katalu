import type { Product, Variant } from "./catalog";
type PhotoProduct = Pick<Product, "photos" | "variants">;
export function productPhoto(product?: PhotoProduct | null, variant?: Pick<Variant, "photo"> | null): string | undefined {
  return variant?.photo?.trim() || product?.photos?.find(photo => !!photo?.trim()) || product?.variants?.find(v => !!v.photo?.trim())?.photo?.trim() || undefined;
}
export function variantPhotoIndex(products: readonly PhotoProduct[]): Map<string, string | undefined> {
  return new Map(products.flatMap(product => product.variants.map(variant => [variant.id, productPhoto(product, variant)] as const)));
}
