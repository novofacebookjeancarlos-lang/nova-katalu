import {syncGoogleFeed,feedEnabled} from "../features/google-feed/feed-storage.server.ts";
import {syncDomainRoute} from "../features/custom-domain/domain-routing.server.ts";
import { adminDb } from "./admin-db.server.ts";
import { assertBillingEnvironment, assertDurableBillingSchema } from "../features/platform-subscription/billing-environment.server.ts";
import { mapAsaasStatus, subscriptionSnapshot } from "../features/platform-subscription/asaas-snapshot.ts";
import { billingControls } from "../features/platform-subscription/billing-durable-policy.ts";

export type Charge = { id: string; subscription?: string; status: string; value: number; dueDate: string; billingType?: string; invoiceUrl?: string; customer?: string; externalReference?: string; currency?: string; deleted?: boolean };
export { adminDb } from './admin-db.server.ts';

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

export class AsaasHttpError extends Error {
  readonly status:number;
  readonly retryAfterSeconds:number;
  constructor(status:number,retryAfter:string|null){
    super("Asaas respondeu HTTP "+status+".");
    this.status=status;
    const seconds=retryAfter&&/^\d+$/.test(retryAfter)?Number(retryAfter):
      retryAfter?Math.ceil((Date.parse(retryAfter)-Date.now())/1000):60;
    this.retryAfterSeconds=Number.isFinite(seconds)?Math.max(60,Math.min(43200,seconds)):60;
  }
}
export async function asaas<T>(path: string, init?: RequestInit): Promise<T> {
  const config = asaasConfig();
  if (!path.startsWith("/") || path.startsWith("//")) throw new Error("Endpoint Asaas inválido.");
  const response = await fetch(`${config.origin}${path}`, {
    ...init, signal: AbortSignal.timeout(15000), headers: {
      access_token: config.key, "User-Agent": "Katalu/0.1", "Content-Type": "application/json",
    },
  });
  if (!response.ok) throw new AsaasHttpError(response.status,response.headers.get("Retry-After"));
  return response.json() as Promise<T>;
}

export async function isPlatformCharge(subscription: string): Promise<boolean> {
  const db = adminDb();
  const { data, error } = await db.from("subscriptions").select("store_id")
    .eq("provider_id", subscription).eq("provider_environment", asaasEnvironment()).maybeSingle();
  if (error) throw error;
  if (data) return true;

  const remote = await asaas<{ externalReference?: string; customer?: string }>(
    `/subscriptions/${encodeURIComponent(subscription)}`,
  );
  const upgradeReference = /^katalu-upgrade-([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})$/i.exec(remote.externalReference ?? "");
  if (upgradeReference) {
    if (!remote.customer) throw new Error("Upgrade sem pagador verificável.");
    const { data: contract, error: contractError } = await db.from("subscriptions")
      .select("provider_id,provider_environment").eq("id", upgradeReference[1])
      .neq("kind","plan").eq("customer_ref",remote.customer).maybeSingle();
    if (contractError) throw contractError;
    if (!contract || contract.provider_environment !== asaasEnvironment()) throw new Error("Upgrade sem vínculo neste ambiente.");
    if (!contract.provider_id) throw new Error("Upgrade do Asaas aguardando vínculo.");
    if (contract.provider_id !== subscription) throw new Error("Upgrade com vínculo divergente.");
    return true;
  }
  const reference = /^vitrina-([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})$/i.exec(remote.externalReference ?? "");
  if (!reference) return false;
  if (!remote.customer) throw new Error("Assinatura sem pagador verificável.");
  const { data: local, error: localError } = await db.from("subscriptions").select("provider_id")
    .eq("store_id", reference[1]).eq("kind","plan").eq("customer_ref", remote.customer)
    .eq("provider_environment", asaasEnvironment()).maybeSingle();
  if (localError) throw localError;
  // An event can arrive before checkout saves the Asaas subscription ID. Retry that event.
  if (local && !local.provider_id) throw new Error("Assinatura do Asaas aguardando vínculo.");
  if (local?.provider_id !== subscription) throw new Error("Assinatura sem vínculo neste ambiente.");
  return true;
}

export function mapStatus(status: string) {
  return mapAsaasStatus(status);
}

export async function settle(event: string, charge: Charge, observedAt: string) {
  if (!charge.subscription) throw new Error("Cobrança sem assinatura.");
  const db = adminDb();
  const environment = asaasEnvironment();
  await assertBillingEnvironment(db,environment);
  const { data: linked, error: linkError } = await db.from("subscriptions")
    .select("provider_environment,store_id,customer_ref").eq("provider_id",charge.subscription)
    .eq("provider_environment",environment).maybeSingle();
  if (linkError || !linked || linked.provider_environment !== environment)
    throw new Error("Cobrança pertence a outra assinatura ou ambiente.");
  const durable = billingControls().configurationPresent;
  if (durable) await assertDurableBillingSchema(db);
  const { amount, outcome } = subscriptionSnapshot(charge, linked, environment);
  const { data, error } = await db.rpc("apply_billing_snapshot", {
    event_key: event, subscription_key: charge.subscription, payment_key: charge.id,
    amount, due: charge.dueDate, outcome, observation: observedAt,
  });
  if (error || !data) throw new Error("Cobrança sem vínculo ou aguardando processamento.");
  // With the reviewed SQL installed, charge/contract changes enqueue effects in the same transaction.
  // Preserve the legacy behavior until the coordinator explicitly enables the durable path.
  if (!durable) {
    if(process.env.KATALU_CUSTOM_DOMAINS_ENABLED==="true")await syncDomainRoute(db,linked.store_id);
    if(feedEnabled())await syncGoogleFeed(db,linked.store_id);
  }
}
