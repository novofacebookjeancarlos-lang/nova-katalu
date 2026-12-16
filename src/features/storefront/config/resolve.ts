import { subcategoryKey } from "../shared/subcategory-navigation";
import type { Catalog } from "../../../lib/catalog";
import { storefrontSettings } from "./schema";
import { layoutSettings } from "./layout-settings";
import { layoutOptions } from "./schema";
import { getThemeId } from "./defaults";
import { purchaseCapabilities } from "./capabilities";

export function resolveStorefront(catalog: Catalog, query = "", category = "") {
  const { layoutId } = catalog.theme;
  const settings = storefrontSettings.parse(catalog.theme.settings);
  const purchase = purchaseCapabilities(catalog.sales_mode, settings);
  const products = catalog.products.filter(product =>
    settings?.showSoldOut !== false || product.variants.some(variant => variant.stock > 0));
  const categories = catalog.categories ?? [...new Set(products.flatMap(product => product.category ? [product.category] : []))];
  const needle = query.trim().normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR");
  const results = products.filter(product => (!category || category === product.category || (product.subcategory_id && category===subcategoryKey(product.subcategory_id)))
    && `${product.name} ${product.category ?? ""} ${product.subcategory ?? ""}`.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR").includes(needle));
  const id = getThemeId(layoutId);
  const design = layoutSettings[id];
  const options = layoutOptions.parse(catalog.theme.settingsByLayout?.[id]);
  return {
    layoutId: id, purchase, settings, products, categories, results,
    columns: Math.max(1,Math.min((catalog.sales_mode!=="storefront"?options?.builder?.styles?.products?.desktop?.columns:undefined) ?? options?.columns ?? design.columns, 5, design.max)),
    sectionOrder: options?.sections,
    showRelated: options?.showRelated !== false,
  };
}

export type StorefrontViewModel = ReturnType<typeof resolveStorefront>;
