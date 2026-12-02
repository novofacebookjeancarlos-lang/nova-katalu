import { createClient } from "@supabase/supabase-js";
import { assertBillingEnvironment } from "../features/platform-subscription/billing-environment.server.ts";

export type Charge = { id: string; subscription?: string; status: string; value: number; dueDate: string; invoiceUrl?: string };
export function adminDb() {
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) throw new Error("Banco da Use Link indisponível.");
  return createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
}

export type AsaasEnvironment = "sandbox" | "production";
export function asaasEnvironment(env: NodeJS.ProcessEnv = process.env): AsaasEnvironment {
  const mode = env.ASAAS_MODE ?? "sandbox";
  if (mode === "sandbox") return "sandbox";
  if (mode === "production" && env.ASAAS_PRODUCTION_ENABLED === "true") return "production";
  throw new Error("Ambiente de cobrança inválido ou não homologado.");
}
export function asaasConfig(env: NodeJS.ProcessEnv = process.env) {
  const mode = asaasEnvironment(env);
  const key = mode === "production" ? env.ASAAS_PRODUCTION_KEY : env.ASAAS_SANDBOX_KEY;
  if (!key) throw new Error("Credencial da cobrança não configurada neste ambiente.");
  return {
    mode,
    key,
    origin: mode === "production" ? "https://api.asaas.com/v3" : "https://api-sandbox.asaas.com/v3",
  } as const;
}

export async function asaas<T>(path: string, init?: RequestInit): Promise<T> {
  const config = asaasConfig();
  if (!path.startsWith("/") || path.startsWith("//")) throw new Error("Endpoint Asaas inválido.");
  const response = await fetch(`${config.origin}${path}`, {
    ...init, signal: AbortSignal.timeout(15000), headers: {
      access_token: config.key, "User-Agent": "UseLink/0.1", "Content-Type": "application/json",
    },
  });
  if (!response.ok) throw new Error(`Asaas respondeu HTTP ${response.status}.`);
  return response.json() as Promise<T>;
}

const outcomes: Record<string, string> = {
  PENDING: "pending", AWAITING_RISK_ANALYSIS: "pending", OVERDUE: "late",
  RECEIVED: "paid", CONFIRMED: "paid", RECEIVED_IN_CASH: "paid",
  REFUNDED: "reversed", CHARGEBACK_REQUESTED: "reversed", CHARGEBACK_DISPUTE: "reversed", DELETED: "canceled",
};
export function mapStatus(status: string) {
  return outcomes[status];
}

export async function settle(event: string, charge: Charge, observedAt: string) {
  const outcome = mapStatus(charge.status);
  if (!charge.subscription || !outcome) return;
  const amount = Math.round(charge.value * 100);
  if (!Number.isSafeInteger(amount) || amount <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(charge.dueDate)) throw new Error("Cobrança inválida.");
  const db = adminDb();
  const environment = asaasEnvironment();
  await assertBillingEnvironment(db,environment);
  const { data: linked, error: linkError } = await db.from("subscriptions")
    .select("provider_environment").eq("provider_id",charge.subscription).maybeSingle();
  if (linkError || !linked || linked.provider_environment !== environment)
    throw new Error("Cobrança pertence a outra assinatura ou ambiente.");
  const { data, error } = await db.rpc("apply_billing_snapshot", {
    event_key: event, subscription_key: charge.subscription, payment_key: charge.id,
    amount, due: charge.dueDate, outcome, observation: observedAt,
  });
  if (error || !data) throw new Error("Cobrança sem vínculo ou aguardando processamento.");
}
