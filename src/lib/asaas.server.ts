import { adminDb } from "./admin-db.server.ts";
import { assertBillingEnvironment } from "../features/platform-subscription/billing-environment.server.ts";
import { mapAsaasStatus } from "../features/platform-subscription/asaas-snapshot.ts";
import { enqueueObservationIfDurable } from "../features/platform-subscription/billing-observation.server.ts";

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
    ...init, redirect:"error", signal: AbortSignal.timeout(15000), headers: {
      access_token: config.key, "User-Agent": "Katalu/0.1", "Content-Type": "application/json",
    },
  });
  if (!response.ok) throw new AsaasHttpError(response.status,response.headers.get("Retry-After"));
  return response.json() as Promise<T>;
}

export function mapStatus(status: string) {
  return mapAsaasStatus(status);
}

/** Queue-only compatibility signature for plan-provider injection. No direct settlement. */
export async function settle(_event: string, charge: Charge, _observedAt: string) {
  if (!charge.subscription) throw new Error("Cobrança sem assinatura.");
  const db = adminDb();
  const environment = asaasEnvironment();
  await assertBillingEnvironment(db,environment);
  const { data: linked, error: linkError } = await db.from("subscriptions")
    .select("provider_environment,store_id,customer_ref").eq("provider_id",charge.subscription)
    .eq("provider_environment",environment).maybeSingle();
  if (linkError || !linked || linked.provider_environment !== environment)
    throw new Error("Cobrança pertence a outra assinatura ou ambiente.");
  await enqueueObservationIfDurable(db,environment,charge.id);
}
