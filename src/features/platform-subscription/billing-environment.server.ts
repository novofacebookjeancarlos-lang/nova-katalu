import type { SupabaseClient } from "@supabase/supabase-js";
import type { AsaasEnvironment } from "../../lib/asaas.server";

/** Falha fechada se o Worker e o Supabase estiverem em ambientes de cobrança distintos. */
export async function assertBillingEnvironment(db: SupabaseClient, expected: AsaasEnvironment) {
  const { data, error } = await db.from("platform_billing_environment")
    .select("environment").eq("singleton",true).single();
  if (error || !data || data.environment !== expected)
    throw new Error("Ambiente de faturamento divergente: publicação bloqueada.");
}
