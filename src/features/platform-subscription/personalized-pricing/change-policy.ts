import type { BaseTerms, VideoTerms } from "./quote.server.ts";
import { pricingConfig } from "./pricing.config.ts";

export type Usage = { products: number; maxPhotosOnProduct: number; videos: number; views: number };
export type UsageKind = "products" | "maxPhotosOnProduct" | "videos" | "views";
type Excess = { resource: UsageKind; current: number; limit: number; remove: number };
type Timing = "unchanged" | "after_payment" | "next_cycle" | "blocked";

function assertUsage(usage: Usage) {
  for (const key of ["products","maxPhotosOnProduct","videos","views"] as const) {
    if (!Number.isSafeInteger(usage[key]) || usage[key] < 0) throw new Error("Uso não conciliado.");
  }
}
function excess(resource: UsageKind, current: number, limit: number): Excess[] {
  return current > limit ? [{ resource, current, limit, remove: current-limit }] : [];
}
function timing(reduced: boolean, increased: boolean, over: Excess[]): Timing {
  return over.length || reduced ? "blocked" : increased ? "after_payment" : "unchanged";
}

/** Existing terms come from the immutable database snapshot. Self-service may only increase the contract. */
export function assessPlanChange(current: BaseTerms, target: BaseTerms, usage: Usage) {
  assertUsage(usage);
  const blocked = [
    ...excess("products",usage.products,target.max_products),
    ...excess("maxPhotosOnProduct",usage.maxPhotosOnProduct,target.max_photos_per_product),
  ];
  const reduced = target.max_products < current.max_products || target.max_photos_per_product < current.max_photos_per_product ||
    (current.sales_mode === "storefront" && target.sales_mode === "catalog") || target.monthly_cents < current.monthly_cents;
  const increased = target.max_products > current.max_products || target.max_photos_per_product > current.max_photos_per_product ||
    (current.sales_mode === "catalog" && target.sales_mode === "storefront") || target.monthly_cents > current.monthly_cents;
  return { timing: timing(reduced,increased,blocked), blocked };
}

/** Cancellation preserves the paid period; no automatic deletion or surprise overage. */
export function assessVideoChange(current: VideoTerms | null, target: VideoTerms | null, usage: Usage) {
  assertUsage(usage);
  if (!target) return { timing: (current ? "next_cycle" : "unchanged") as Timing, blocked: [] as Excess[] };
  const blocked = [...excess("videos",usage.videos,target.max_videos),
    ...excess("views",usage.views,target.max_views_per_cycle)];
  const reduced = !!current && (target.max_videos < current.max_videos || target.max_views_per_cycle < current.max_views_per_cycle ||
    target.monthly_cents < current.monthly_cents);
  const increased = !current || target.max_videos > current.max_videos || target.max_views_per_cycle > current.max_views_per_cycle ||
    target.monthly_cents > current.monthly_cents;
  return { timing: timing(reduced,increased,blocked), blocked };
}

export function usageStatus(used: number, limit: number) {
  if (!Number.isSafeInteger(used) || used < 0 || !Number.isSafeInteger(limit) || limit <= 0)
    throw new Error("Uso ou limite inválido.");
  return used >= limit ? "limit" : used * 100 >= limit * pricingConfig.usageWarningPercent ? "warning" : "normal";
}
