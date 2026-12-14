import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { readProductPage, type ProductFilters } from "./product-list-read";
import { readWorkspace } from "./workspace-read";

type PageResult = {
  key: string;
  data?: Awaited<ReturnType<typeof readProductPage>>;
  failed?: true;
};

export function useProductPage(db: SupabaseClient, shop: string, filters: ProductFilters, page: number, active: boolean) {
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<PageResult>();
  const { query, category, visibility, sort } = filters;
  const key = JSON.stringify([shop, query, category, visibility, sort, page, revision]);

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    const load = () => {
      void readWorkspace(signal => readProductPage(db, shop, { query, category, visibility, sort }, page, signal),
        controller.signal).then(data => {
        if (!controller.signal.aborted) setResult({ key, data });
      }).catch(() => {
        if (!controller.signal.aborted) setResult({ key, failed: true });
      });
    };
    const timer = query ? setTimeout(load, 250) : undefined;
    if (!query) load();
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [db, shop, query, category, visibility, sort, page, active, key]);

  const current = result?.key === key ? result : undefined;
  return { state: current?.data, loading: !current, failed: !!current?.failed, reload: () => setRevision(current => current + 1) };
}
