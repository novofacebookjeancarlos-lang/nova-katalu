import { useEffect, useState } from "react";
import type { Variant } from "../../lib/catalog";
import type { MerchantProduct } from "./types";

export const productSections = ["identity", "photos", "prices", "stock", "shipping", "visibility"] as const;
type Section = (typeof productSections)[number];

function currencyInput(value?: number | null) {
  return value == null ? "" : (value / 100).toFixed(2);
}

export function useProductDraft(shop: string, product: MerchantProduct | undefined, copying: boolean, simpleVariant: Variant | undefined) {
  const key = `katalu:product-draft:v1:${shop}:${copying ? "copy:" : ""}${product?.id ?? "new"}`;
  const [initial] = useState(() => ({
    id: (!copying && product?.id) || crypto.randomUUID(),
    defaultVariantId: (!copying && simpleVariant?.id) || crypto.randomUUID(),
    section: "identity" as Section,
    withOptions: Boolean(product?.variants.length && !simpleVariant),
    name: copying && product ? `${product.name.slice(0, 112)} (cópia)` : product?.name ?? "",
    description: product?.description ?? "",
    featuredLaunch: copying ? false : product?.featured_launch === true,
    category: product?.category_id ?? "",
    subcategory: product?.subcategory_id ?? "",
    price: currencyInput(product?.price_cents),
    promotion: currencyInput(product?.sale_price_cents),
    cost: currencyInput(product?.cost_cents),
    stock: simpleVariant?.stock ? String(simpleVariant.stock) : "",
    sku: copying ? "" : product?.sku ?? "",
    barcode: copying ? "" : product?.barcode ?? "",
    photos: product?.photos ?? [],
    railViews: product?.rail_views ?? [],
    options: (simpleVariant ? [] : product?.variants ?? []).map(variant => copying
      ? { ...variant, id: crypto.randomUUID(), sku: null } : variant),
  }));
  type Draft = typeof initial;
  const [draft, setDraft] = useState<Draft>(() => {
    try {
      const cached: unknown = JSON.parse(sessionStorage.getItem(key) ?? "null");
      if (!cached || typeof cached !== "object") return initial;
      const saved = cached as Partial<Draft>;
      if (!saved.section || !productSections.includes(saved.section) || !Array.isArray(saved.options) ||
          !Array.isArray(saved.photos) || typeof saved.name !== "string" || typeof saved.stock !== "string") return initial;
      return { ...initial, ...saved, railViews:Array.isArray(saved.railViews)?saved.railViews:initial.railViews };
    } catch {
      return initial;
    }
  });

  useEffect(() => {
    if (draft === initial) return;
    try { sessionStorage.setItem(key, JSON.stringify(draft)); } catch { /* Storage can be disabled. */ }
  }, [draft, initial, key]);

  function change<K extends keyof Draft>(field: K, value: Draft[K] | ((previous: Draft[K]) => Draft[K])) {
    setDraft(current => ({
      ...current, [field]: typeof value === "function" ? value(current[field]) : value,
    }));
  }

  function clear() {
    try { sessionStorage.removeItem(key); } catch { /* Storage can be disabled. */ }
  }

  return { draft, change, clear, changed: draft !== initial };
}

