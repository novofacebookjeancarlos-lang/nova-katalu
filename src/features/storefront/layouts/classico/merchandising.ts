import {inProductCategory} from "../../../../lib/product-categories";
import type { Product } from "../../../../lib/catalog";

export function buildStorefrontShelves(categories: string[], products: Product[], columns: number) {
  const used = new Set<string>();
  return categories.flatMap(category => {
    const matching = products.filter(product => !used.has(product.id) && inProductCategory(product,category));
    const available = (product: Product) => product.variants.some(variant => variant.stock > 0);
    const items = [...matching.filter(available), ...matching.filter(product => !available(product))].slice(0, columns);
    if (items.length < 2) return [];
    items.forEach(product => used.add(product.id));
    return [{ category, items }];
  }).slice(0, 3);
}
