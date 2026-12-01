import type { SupabaseClient } from "@supabase/supabase-js";

export type Store = { id: string; slug: string; email: string; suspended_at: string | null; subscription: string | null; paid_until: string | null };
export type Charge = { provider_payment_id: string; store_id: string; amount_cents: number; status: string; due_on: string };
export type AuditEvent = { id: string; store_id: string; actor_id: string; action: string; reason: string; occurred_at: string };
export type PlatformMetrics = {
  stores_total: number; subscriptions_active: number;
  paid_revenue_30d_cents: number; paid_charges_30d: number;
};
export type ControlData = { stores: Store[]; charges: Charge[]; events: AuditEvent[]; metrics: PlatformMetrics };

export async function loadControlData(db: SupabaseClient): Promise<ControlData | null> {
  const role = await db.rpc("is_platform_admin");
  if (role.error) throw role.error;
  if (role.data !== true) return null;

  const [stores, charges, events, metricResult] = await Promise.all([
    db.rpc("control_stores"),
    db.from("billing_charges").select("provider_payment_id,store_id,amount_cents,status,due_on").order("due_on", { ascending: false }).limit(200),
    db.from("admin_events").select("id,store_id,actor_id,action,reason,occurred_at").order("occurred_at", { ascending: false }).limit(100),
    db.rpc("control_metrics"),
  ]);

  const error = stores.error ?? charges.error ?? events.error ?? metricResult.error;
  if (error) throw error;
  const metrics = metricResult.data?.[0] as PlatformMetrics | undefined;
  if (!metrics) throw new Error("Métricas administrativas indisponíveis.");
  return { stores: stores.data ?? [], charges: charges.data ?? [], events: events.data ?? [], metrics };
}

export async function setSuspension(db: SupabaseClient, store: Store, reason: string) {
  const { error } = await db.rpc("control_store_status", { shop: store.id, suspended: !store.suspended_at, reason });
  if (error) throw error;
}
