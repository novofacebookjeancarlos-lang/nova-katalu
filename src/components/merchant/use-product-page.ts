import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { readProductPage, type ProductFilters } from "./product-list-read";

export function useProductPage(db: SupabaseClient, shop: string, filters: ProductFilters, page: number, active: boolean) {
  const [revision, setRevision] = useState(0);
  const [response, setResponse] = useState<{ page: number; filters: ProductFilters; revision: number; data: Awaited<ReturnType<typeof readProductPage>> }>();
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    setLoading(true);
    setFailed(false);
    const timeout = setTimeout(() => {
      controller.abort();
      setFailed(true);
      setLoading(false);
    }, 10_000);
    const timer = setTimeout(() => {
      void readProductPage(db, shop, filters, page, controller.signal).then(data => {
        if (!controller.signal.aborted) setResponse({ page, filters, revision, data });
      }).catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      }).finally(() => {
        clearTimeout(timeout);
        if (!controller.signal.aborted) setLoading(false);
      });
    }, filters.query ? 250 : 0);
    return () => {
      clearTimeout(timer);
      clearTimeout(timeout);
      controller.abort();
    };
  }, [db, shop, filters, page, active, revision]);
  const state = response?.page === page && response.filters === filters && response.revision === revision ? response.data : undefined;
  return { state, loading: loading || (!state && !failed), failed, reload: () => setRevision(current => current + 1) };
}
