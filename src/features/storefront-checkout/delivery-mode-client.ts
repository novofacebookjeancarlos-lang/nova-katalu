import type { SupabaseClient } from "@supabase/supabase-js";

export type DeliveryMode = "payment_only" | "payment_and_shipping" | "whatsapp";

export async function saveDeliveryMode(
  db: SupabaseClient,
  args: { shop: string; mode: DeliveryMode; expected_mode: DeliveryMode | null },
) {
  const { data: current } = await db.auth.getSession();
  const result = await db.rpc("save_checkout_delivery_mode", args);
  if (result.error?.code !== "42501" || !current.session) return result;

  const refreshed = await db.auth.refreshSession();
  if (refreshed.error || refreshed.data.session?.user.id !== current.session.user.id) return result;
  return db.rpc("save_checkout_delivery_mode", args);
}
