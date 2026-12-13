import type { Product } from "../../../../lib/catalog";

/** Only explicit merchant selections enter Lançamentos. The seeded demo keeps its showcase. */
export function launchProducts(products: readonly Product[], demo = false): Product[] {
  return (demo ? products : products.filter(product => product.featured_launch === true)).slice(0, 16);
}
