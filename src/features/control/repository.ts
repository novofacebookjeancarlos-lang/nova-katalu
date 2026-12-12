import type { SupabaseClient } from "@supabase/supabase-js";

export type Store = { id: string; slug: string; email: string; suspended_at: string | null };
export type AuditEvent = { id: string; store_id: string; actor_id: string; action: string; reason: string; occurred_at: string };
export type ControlData = { stores: Store[]; events: AuditEvent[] };

export async function loadControlData(db: SupabaseClient): Promise<ControlData | null> {
  const role = await db.rpc("control_verified_admin_session");
  if (role.error) throw role.error;
  if (role.data !== true) return null;

  const [stores, events] = await Promise.all([
    db.rpc("control_stores"),
    db.from("admin_events").select("id,store_id,actor_id,action,reason,occurred_at").order("occurred_at", { ascending: false }).limit(100),
  ]);

  const error = stores.error ?? events.error;
  if (error) throw error;
  return { stores: stores.data ?? [], events: events.data ?? [] };
}

export async function setSuspension(db: SupabaseClient, store: Store, reason: string) {
  const { error } = await db.rpc("control_store_status", { shop: store.id, suspended: !store.suspended_at, reason });
  if (error) throw error;
}
