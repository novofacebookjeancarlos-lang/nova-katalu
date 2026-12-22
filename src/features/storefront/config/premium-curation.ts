import type { Catalog, Product, Theme } from "../../../lib/catalog";
import { premiumLayoutIds } from "./defaults";

export const premiumHomeLimit = 12;
export const premiumCategoryLimit = 100;
export const isPremiumLayout = (id: Theme["layoutId"]) => premiumLayoutIds.some(layout => layout === id);
export function premiumCuration(theme: Theme) {
 const options = theme.settingsByLayout?.[theme.layoutId];
 return { ids: options?.premiumHomeProductIds ?? [], categoryOrder: options?.premiumCategoryOrder ?? [] };
}
/** Only order products already authorized by the catalog projection. */
export function featuredRail(catalog: Catalog, products: Product[], fallbackLimit = premiumHomeLimit) {
 const ids = premiumCuration(catalog.theme).ids;
 if (!ids.length) return products.slice(0, fallbackLimit);
 const byId = new Map(products.map(product => [product.id, product]));
 const selected = [...new Set(ids)].slice(0, premiumHomeLimit).flatMap(id => byId.get(id) ?? []);
 return selected.length ? selected : products.slice(0, premiumHomeLimit);
}
export function orderedCategories(categories: readonly string[], order: readonly string[]) {
 const available = new Set(categories);
 const ordered = [...new Set(order)].filter(name => available.has(name));
 return [...new Set([...ordered, ...categories])];
}
export function moveItem<T>(items: readonly T[], index: number, direction: -1 | 1): T[] {
 const result = [...items], target = index + direction;
 if (index >= 0 && target >= 0 && index < result.length && target < result.length)
  [result[index], result[target]] = [result[target]!, result[index]!];
 return result;
}
