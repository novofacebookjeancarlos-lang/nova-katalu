import { useCallback, useEffect, useMemo, useState } from "react";
import { subcategoryKey } from "./subcategory-key";
import { peekPremiumBrowseWindow, readPremiumBrowseWindow } from "./premium-visit-cache";
import { isCatalogUuid, publicCatalogPageSize, readPublicCatalogWindow, type PublicCatalogWindow } from "./public-catalog-window";

export type PublicListingControls = {
  query: string; setQuery: (query: string) => void;
  setFavorites: (ids: string[] | undefined) => void;
  failed?: boolean;
  hasMore?: boolean;
  retry?: () => void;
  loadMore?: () => void;
  loading?: boolean;
  category?: string;
  setCategory?: (category: string) => void;
  railSource?: { initial: PublicCatalogWindow; category: string };
  collection?: PublicCatalogWindow;
};

export function usePublicCatalogListing(initial: PublicCatalogWindow, category: string, initialCategory: string, detail: boolean, localCategories = false) {
  const [query, setQuery] = useState("");
  const [favorites, setFavorites] = useState<string[]>();
  const [pages, setPages] = useState<{ key: string; initial: PublicCatalogWindow; data: PublicCatalogWindow }>();
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [unavailableFor, setUnavailableFor] = useState<PublicCatalogWindow>();
  const [revision, setRevision] = useState(0);
  const [next, setNext] = useState(0);
  const paged = typeof initial.hasMore === "boolean";
  const phrase = favorites ? "" : query.trim().slice(0, 100);
  const key = JSON.stringify([category, phrase, favorites]);
  const starting = !phrase && category === initialCategory && !favorites;
  const cachedFirst = localCategories && !favorites && !starting && next === 0
    ? peekPremiumBrowseWindow(initial.slug, { category_name: category, phrase }) : undefined;
  const matching = pages?.key === key && pages.initial === initial ? pages.data
    : cachedFirst?.id === initial.id ? cachedFirst : undefined;
  // A complete public window can be filtered immediately without another request.
  const local = localCategories && paged && !initial.hasMore && !initial.requestedProduct &&
    !phrase && !favorites && (!initialCategory || category === initialCategory);
  const localListing = useMemo(() => local && category ? { ...initial, products: initial.products.filter(product =>
    product.category === category || (product.subcategory_id && subcategoryKey(product.subcategory_id) === category)) } : initial,
    [local, category, initial]);
  const listing = local ? localListing : matching ?? (starting || !paged ? initial : { ...initial, products: [], hasMore: false });

  useEffect(() => {
    if (!paged || detail || local || (starting && next === 0)) {
      setFailed(false);
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setFailed(false);
    const timer = setTimeout(() => {
      async function load() {
        const filters = { category_name: category, phrase, page_offset: next };
        if (!favorites) return localCategories
          ? readPremiumBrowseWindow(initial.slug, filters, controller.signal)
          : readPublicCatalogWindow(initial.slug, filters, controller.signal);
        const selected = favorites.filter(isCatalogUuid);
        const windows = [];
        for (let offset = 0; offset < selected.length; offset += 50) {
          const window = await readPublicCatalogWindow(initial.slug, { product_refs: selected.slice(offset, offset + 50) }, controller.signal);
          if (!window) return null;
          windows.push(window);
        }
        return { ...initial, products: windows.flatMap(window => window.products), hasMore: false };
      }
      void load().then(data => {
        if (controller.signal.aborted) return;
        if (!data) { setUnavailableFor(initial); return; }
        setPages(old => {
          const previous = next > 0 ? (old?.key === key && old.initial === initial ? old.data.products : initial.products) : [];
          const distinct = new Map([...previous, ...data.products].map(product => [product.id, product]));
          return { key, initial, data: { ...data, products: [...distinct.values()], hasMore: data.hasMore ?? false,
            launchProducts: starting ? initial.launchProducts : data.launchProducts } };
        });
      }).catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      }).finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    }, phrase && !next ? 250 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [initial, category, detail, starting, paged, key, phrase, favorites, next, revision, local, localCategories]);

  function search(value: string) { setQuery(value); setNext(0); }
  const showFavorites = useCallback((ids: string[] | undefined) => { setFavorites(ids); setNext(0); }, []);
  // Reset page offset when a category or a router revalidation supplies a new first page.
  useEffect(() => { setNext(0); }, [initial, category]);
  return {
    listing, paged, query, setQuery: search, setFavorites: showFavorites,
    loading: !local && (loading && !cachedFirst || (paged && !detail && !starting && !matching && !failed)), failed, unavailable: unavailableFor === initial, retry: () => setRevision(n => n + 1),
    loadMore: () => setNext(offset => offset + publicCatalogPageSize),
  };
}
