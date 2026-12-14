import { useCallback, useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { readWorkspace } from "./workspace-read";
import { z } from "zod";

const overviewSchema = z.object({
  orders: z.number(), pending: z.number(), sold: z.number(), revenue: z.number(),
  products: z.number(), visible: z.number(), categories: z.number(),
  daily: z.array(z.object({ day: z.string(), value: z.number(), count: z.number() })),
  recent: z.array(z.object({
    id: z.string(), order_code: z.string().nullable(), status: z.string(), buyer: z.string(),
    total_cents: z.number(), created_at: z.string(), confirmed_at: z.string().nullable(),
  })),
  featured: z.array(z.object({ id: z.string(), name: z.string(), photo: z.string().nullable() })),
});

export type MerchantOverview = z.infer<typeof overviewSchema>;

export function useMerchantOverview(db: SupabaseClient, shop: string, enabled: boolean) {
  const [summary, setSummary] = useState<MerchantOverview>();
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const retry = useCallback(() => setRevision(n => n + 1), []);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    setFailed(false);
    setSummary(undefined);
    async function load() {
      try {
        const { data, error } = await readWorkspace(signal => db.rpc("merchant_overview_summary", { shop }).abortSignal(signal));
        if (controller.signal.aborted) return;
        if (error) throw error;
        setSummary(overviewSchema.parse(data));
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }
    void load();
    return () => controller.abort();
  }, [db, shop, enabled, revision]);
  return { summary, failed, retry };
}
