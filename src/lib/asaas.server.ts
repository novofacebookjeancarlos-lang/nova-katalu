import { createClient } from "@supabase/supabase-js";

export type Charge = { id: string; subscription?: string; status: string; value: number; dueDate: string; billingType?: string };
export function adminDb() {
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) throw new Error("Banco da Use Link indisponível.");
  return createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
}

export function asaasSandbox() {
  return !process.env.ASAAS_PRODUCTION_KEY;
}

export async function asaas<T>(path: string, init?: RequestInit): Promise<T> {
  const sandbox = asaasSandbox();
  const key = sandbox ? process.env.ASAAS_SANDBOX_KEY : process.env.ASAAS_PRODUCTION_KEY;
  if (!key) throw new Error("Configure a integração Asaas da Use Link.");
  const host = sandbox ? "api-sandbox.asaas.com" : "api.asaas.com";
  const response = await fetch(`https://${host}/v3${path}`, {
    ...init, signal: AbortSignal.timeout(15000), headers: { access_token: key, "User-Agent": "UseLink/0.1", "Content-Type": "application/json" },
  });
  if (!response.ok) throw new Error(`Asaas respondeu HTTP ${response.status}.`);
  return response.json() as Promise<T>;
}

const outcomes: Record<string, string> = {
  PENDING: "pending", AWAITING_RISK_ANALYSIS: "pending", OVERDUE: "late",
  RECEIVED: "paid", CONFIRMED: "paid", RECEIVED_IN_CASH: "paid",
  REFUNDED: "reversed", CHARGEBACK_REQUESTED: "reversed", CHARGEBACK_DISPUTE: "reversed", DELETED: "canceled",
};
export async function isPlatformCharge(subscription: string): Promise<boolean> {
  const db = adminDb();
  const { data, error } = await db.from("subscriptions").select("store_id")
    .eq("provider_id", subscription).maybeSingle();
  if (error) throw error;
  if (data) return true;

  const remote = await asaas<{ externalReference?: string; customer?: string }>(
    `/subscriptions/${encodeURIComponent(subscription)}`,
  );
  const reference = /^vitrina-([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})$/i.exec(remote.externalReference ?? "");
  if (!reference || !remote.customer) return false;
  const { data: local, error: localError } = await db.from("subscriptions").select("provider_id")
    .eq("store_id", reference[1]).eq("customer_ref", remote.customer).maybeSingle();
  if (localError) throw localError;
  // An event can arrive before checkout saves the Asaas subscription ID. Retry that event.
  if (local && !local.provider_id) throw new Error("Assinatura do Asaas aguardando vínculo.");
  return local?.provider_id === subscription;
}

export function mapStatus(status: string) {
  return outcomes[status];
}

export async function settle(event: string, charge: Charge, observedAt: string) {
  const outcome = mapStatus(charge.status);
  if (!charge.subscription || !outcome) return;
  const amount = Math.round(charge.value * 100);
  if (!Number.isSafeInteger(amount) || amount <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(charge.dueDate)) throw new Error("Cobrança inválida.");
  const { data, error } = await adminDb().rpc("apply_billing_snapshot", {
    event_key: event, subscription_key: charge.subscription, payment_key: charge.id,
    amount, due: charge.dueDate, outcome, observation: observedAt,
  });
  if (error || !data) throw new Error("Cobrança sem vínculo ou aguardando processamento.");
}
