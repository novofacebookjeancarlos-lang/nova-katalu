import { readPublicCatalogWindow, type PublicCatalogWindow } from "./public-catalog-window";

type BrowseFilters = { category_name?: string; phrase?: string; page_offset?: number };
type Entry = { slug: string; data?: PublicCatalogWindow; pending?: Promise<PublicCatalogWindow | null>; controller?: AbortController };
const entries = new Map<string, Entry>();
const maxWindows = 64;
const keyOf = (slug: string, filters: BrowseFilters) =>
  JSON.stringify([slug, filters.category_name ?? "", filters.phrase ?? "", filters.page_offset ?? 0]);
const eligible = (data: PublicCatalogWindow | null | undefined): data is PublicCatalogWindow =>
  Boolean(data && data.id !== "demo" && data.theme.layoutId === "premium-masculino" && !data.requestedProduct);

// Browser-memory cache of public browsing projections only. Never use this
// for product detail, private preview, variant restoration or checkout.
export function peekPremiumBrowseWindow(slug: string, filters: BrowseFilters = {}) {
  if (typeof window === "undefined") return undefined;
  return entries.get(keyOf(slug, filters))?.data;
}

function retain(key: string, entry: Entry) {
  entries.delete(key);
  entries.set(key, entry);
  // Bound memory without canceling work another component may still be using.
  for (const [oldKey, old] of entries) {
    if (entries.size <= maxWindows) break;
    if (!old.pending) entries.delete(oldKey);
  }
}

export function seedPremiumBrowseWindow(data: PublicCatalogWindow, category: string) {
  if (typeof window === "undefined" || !eligible(data)) return;
  const key = keyOf(data.slug, { category_name: category });
  if (!entries.has(key)) retain(key, { slug: data.slug, data });
}

export function clearPremiumVisitCache(slug: string) {
  if (typeof window === "undefined") return;
  for (const [key, entry] of entries) {
    if (entry.slug !== slug) continue;
    entries.delete(key);
    entry.controller?.abort();
  }
}

export async function readPremiumBrowseWindow(slug: string, filters: BrowseFilters, signal?: AbortSignal) {
  if (typeof window === "undefined") return readPublicCatalogWindow(slug, filters, signal);
  if (signal?.aborted) throw new DOMException("Operação cancelada", "AbortError");
  const key = keyOf(slug, filters);
  const existing = entries.get(key);
  if (existing?.data) {
    retain(key, existing);
    return existing.data;
  }
  // A rail and grid can request the same category simultaneously. Their
  // individual cleanup must not abort the shared browser request.
  if (existing?.pending) return existing.pending;
  const controller = new AbortController();
  const entry: Entry = { slug, controller };
  entry.pending = readPublicCatalogWindow(slug, filters, controller.signal).then(data => {
    if (entries.get(key) === entry) {
      if (eligible(data)) retain(key, { slug, data });
      else entries.delete(key);
    }
    return data;
  }, error => {
    if (entries.get(key) === entry) entries.delete(key);
    throw error;
  });
  retain(key, entry);
  return entry.pending;
}
