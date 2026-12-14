import type { Product, Variant } from "./catalog";
type PhotoProduct = Pick<Product, "photos"> & { variants: readonly Pick<Variant, "photo">[] };
export function productPhotoSources(product?: PhotoProduct | null, variant?: Pick<Variant, "photo"> | null):string[]{
 return [...new Set([variant?.photo,...(product?.photos??[]),...(product?.variants??[]).map(v=>v.photo)].flatMap(v=>typeof v==="string"&&v.trim()?[v.trim()]:[]))];
}
export function productPhoto(product?: PhotoProduct | null, variant?: Pick<Variant, "photo"> | null): string | undefined { return productPhotoSources(product,variant)[0]; }
export function variantPhotoIndex(products: readonly Pick<Product, "photos" | "variants">[]): Map<string, string | undefined> {
  return new Map(products.flatMap(product => product.variants.map(variant => [variant.id, productPhoto(product, variant)] as const)));
}
