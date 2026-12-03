import {syncGoogleFeed,feedEnabled} from "../features/google-feed/feed-storage.server.ts";
import {syncDomainRoute} from "../features/custom-domain/domain-routing.server.ts";
import { createClient } from "@supabase/supabase-js";
import { assertBillingEnvironment } from "../features/platform-subscription/billing-environment.server.ts";

export type Charge = { id: string; subscription?: string; status: string; value: number; dueDate: string; billingType?: string; invoiceUrl?: string };
export function adminDb() {
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) throw new Error("Banco da Katálu indisponível.");
  return createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
}

export type AsaasEnvironment = "sandbox" | "production";
export function asaasEnvironment(env: NodeJS.ProcessEnv = process.env): AsaasEnvironment {
  // A chave real já configurada no Worker é a origem da operação comercial.
  // Uma configuração contraditória nunca muda silenciosamente para Sandbox.
  const mode = env.ASAAS_MODE ?? (env.ASAAS_PRODUCTION_KEY ? "production" : "sandbox");
  if (mode === "production") {
    if (!env.ASAAS_PRODUCTION_KEY)
      throw new Error("Credencial de produção Asaas não configurada.");
    return "production";
  }
  if (mode === "sandbox" && !env.ASAAS_PRODUCTION_KEY) return "sandbox";
  throw new Error("Ambiente Asaas inconsistente: produção e Sandbox misturados.");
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
      access_token: config.key, "User-Agent": "Katalu/0.1", "Content-Type": "application/json",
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
export async function isPlatformCharge(subscription: string): Promise<boolean> {
  const db = adminDb();
  const { data, error } = await db.from("subscriptions").select("store_id")
    .eq("provider_id", subscription).maybeSingle();
  if (error) throw error;
  if (data) return true;

  const remote = await asaas<{ externalReference?: string; customer?: string }>(
    `/subscriptions/${encodeURIComponent(subscription)}`,
  );
  const upgradeReference = /^katalu-upgrade-([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})$/i.exec(remote.externalReference ?? "");
  if (upgradeReference && remote.customer) {
    const { data: contract, error: contractError } = await db.from("subscriptions")
      .select("provider_id,provider_environment").eq("id", upgradeReference[1])
      .neq("kind","plan").eq("customer_ref",remote.customer).maybeSingle();
    if (contractError) throw contractError;
    if (!contract || contract.provider_environment !== asaasEnvironment()) return false;
    if (!contract.provider_id) throw new Error("Upgrade do Asaas aguardando vínculo.");
    return contract.provider_id === subscription;
  }
  const reference = /^vitrina-([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})$/i.exec(remote.externalReference ?? "");
  if (!reference || !remote.customer) return false;
  const { data: local, error: localError } = await db.from("subscriptions").select("provider_id")
    .eq("store_id", reference[1]).eq("kind","plan").eq("customer_ref", remote.customer).maybeSingle();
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
  const db = adminDb();
  const environment = asaasEnvironment();
  await assertBillingEnvironment(db,environment);
  const { data: linked, error: linkError } = await db.from("subscriptions")
    .select("provider_environment,store_id").eq("provider_id",charge.subscription).maybeSingle();
  if (linkError || !linked || linked.provider_environment !== environment)
    throw new Error("Cobrança pertence a outra assinatura ou ambiente.");
  const { data, error } = await db.rpc("apply_billing_snapshot", {
    event_key: event, subscription_key: charge.subscription, payment_key: charge.id,
    amount, due: charge.dueDate, outcome, observation: observedAt,
  });
  if (error || !data) throw new Error("Cobrança sem vínculo ou aguardando processamento.");
  if(process.env.KATALU_CUSTOM_DOMAINS_ENABLED==="true")await syncDomainRoute(db,linked.store_id);
  if(feedEnabled())await syncGoogleFeed(db,linked.store_id);
}
