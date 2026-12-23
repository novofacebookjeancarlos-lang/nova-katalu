import { useEffect, useState } from "react";
import type { PublicCatalogWindow } from "./public-catalog-window";
import { readPremiumBrowseWindow } from "./premium-visit-cache";

type CollectionWindow = { initial: PublicCatalogWindow; category: string };

// This state is owned by ShopContent, whose key includes the shop id and slug.
// Product-only loader results never become the source of the public collection.
export function usePremiumCollectionWindow(initial: PublicCatalogWindow, category: string, enabled: boolean, product?: string) {
  const [window, setWindow] = useState<CollectionWindow | undefined>(() =>
    enabled && !initial.requestedProduct ? { initial, category } : undefined);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const missing = enabled && !window && Boolean(initial.requestedProduct);

  useEffect(() => {
    if (!enabled || initial.requestedProduct || product) return;
    setWindow(old => old?.category === category &&
      (old.initial === initial || JSON.stringify(old.initial) === JSON.stringify(initial))
      ? old : { initial, category });
    setFailed(false);
  }, [enabled, initial, category, product]);

  // A direct product URL initially receives only that product. Warm its actual
  // collection in the background so returning home never depends on a parent
  // route reload or mistakes this one-product result for the first page.
  useEffect(() => {
    if (!missing) return;
    const controller = new AbortController();
    setFailed(false);
    void readPremiumBrowseWindow(initial.slug, { category_name: "" }, controller.signal)
      .then(data => {
        if (controller.signal.aborted) return;
        if (!data || data.id !== initial.id || data.requestedProduct) { setFailed(true); return; }
        setWindow({ initial: data, category: "" });
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [missing, initial.slug, initial.id, revision]);

  // A fresh home projection with changed published appearance is authoritative.
  // Do not render an older logo/rail selection from the retained collection for
  // even one frame while the synchronization effect commits the new window.
  const refreshedTheme = enabled && window && !product && !initial.requestedProduct &&
    JSON.stringify(window.initial.theme) !== JSON.stringify(initial.theme);
  return {
    source: enabled && window && !refreshedTheme ? window : { initial, category },
    waiting: missing && !failed, failed: missing && failed,
    retry: () => setRevision(value => value + 1),
  };
}
