import type { SupabaseClient } from "@supabase/supabase-js";
import type { AsaasEnvironment } from "../../lib/asaas.server.ts";

/** Falha fechada se o Worker e o Supabase estiverem em ambientes de cobrança distintos. */
export async function assertBillingEnvironment(db: SupabaseClient, expected: AsaasEnvironment) {
  const { data, error } = await db.from("platform_billing_environment")
    .select("environment").eq("singleton",true).single();
  if (error || !data || data.environment !== expected)
    throw new Error("Ambiente de faturamento divergente: publicação bloqueada.");
}

/** Refuse to bypass legacy projections until the reviewed SQL is installed. */
export async function assertDurableInboxSchema(db: SupabaseClient) {
  const ready=await db.rpc("billing_single_admission_ready");
  if(ready.error||ready.data!==true)throw Error("BILLING_INBOX_SCHEMA_MISMATCH");
  const {data,error}=await db.rpc("billing_inbox_release_marker");
  if(error||data!=="roberto-inbox-v3")throw Error("BILLING_INBOX_SCHEMA_MISMATCH");
}
export async function assertDurableBillingSchema(db: SupabaseClient) {
  const ready=await db.rpc("billing_single_admission_ready");
  if(ready.error||ready.data!==true)throw Error("BILLING_DURABLE_SCHEMA_MISMATCH");
  const { data, error } = await db.rpc("billing_durable_release_marker");
  if (error || data !== "roberto-billing-durable-v3") throw Error("BILLING_DURABLE_SCHEMA_MISMATCH");
  const integrated=await db.rpc("billing_commercial_release_marker");
  if(integrated.error||integrated.data!=="roberto-adao-atomic-v3")throw Error("BILLING_COMMERCIAL_SCHEMA_MISMATCH");
}

export async function assertCanonicalLifecycle(db:SupabaseClient){
 const {data,error}=await db.rpc("billing_canonical_lifecycle_ready");
 if(error||data!==true)throw Error("BILLING_CANONICAL_LIFECYCLE_MISMATCH");
}
