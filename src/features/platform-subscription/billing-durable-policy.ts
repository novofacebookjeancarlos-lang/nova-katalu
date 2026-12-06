export const durableBillingEnabled = (env: Record<string, string | undefined> = process.env) =>
  !!env.ASAAS_PLATFORM_ACCOUNT_ID && !!env.ASAAS_PLATFORM_WALLET_ID;

export type BillingJobKind = "payment" | "domain" | "google_feed" | "recurrence";
export type BillingJob = {
  id: string; leaseId: string; kind: BillingJobKind; eventKey: string;
  eventType: string | null; paymentId: string | null; storeId: string | null; accountId?: string; attempts?: number;
};
export type JobResult = "done" | "retry" | "quarantine";
export type JobCode = "PAYMENT_RECONCILE" | "EFFECT_RETRY" | "IDENTITY_MISMATCH" | "INVALID_AMOUNT" | "INVALID_DUE_DATE" | "STATUS_REVIEW" | "RATE_LIMIT";
export function classifyJobFailure(kind: BillingJobKind, error: unknown): { result: JobResult; code: JobCode } {
  if (kind !== "payment") return { result: "retry", code: "EFFECT_RETRY" };
  const message = error instanceof Error ? error.message : "";
  if (message === "Asaas respondeu HTTP 429.") return {result:"retry",code:"RATE_LIMIT"};
  if (["BILLING_IDENTITY_MISMATCH","BILLING_UNLINKED_PAYMENT","BILLING_LATE_PROPORTIONAL_PAYMENT","AI_TOPUP_MISMATCH","BILLING_INVALID_SNAPSHOT","BILLING_INVALID_REFUNDS"].includes(message))
    return { result: "quarantine", code: "IDENTITY_MISMATCH" };
  if (message === "BILLING_INVALID_AMOUNT") return {result:"quarantine",code:"INVALID_AMOUNT"};
  if (message === "INVALID_AMOUNT" || message === "INVALID_DUE_DATE")
    return { result: "quarantine", code: message };
  if (message === "BILLING_STATUS_REVIEW" || message === "AI_TOPUP_STATUS_REVIEW")
    return { result: "retry", code: "STATUS_REVIEW" };
  return { result: "retry", code: "PAYMENT_RECONCILE" };
}

function validJobIdentity(job: BillingJob, expectedKind: BillingJobKind) {
  return typeof job.id==="string" && /^[1-9][0-9]{0,18}$/.test(job.id) && job.kind===expectedKind && typeof job.eventKey==="string" && job.eventKey.length>0 && job.eventKey.length<=150;
}
function uuid(v: unknown) { return typeof v==="string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(v); }

export function validateBillingJob(raw: unknown, expectedKind: BillingJobKind): BillingJob {
  if (!raw || typeof raw !== "object") throw Error("INVALID_JOB");
  const job = raw as BillingJob;
  if(!validJobIdentity(job,expectedKind)||!uuid(job.leaseId))throw Error("INVALID_JOB");
  if (job.kind === "payment") {
    if (typeof job.paymentId !== "string" || !/^pay_[a-zA-Z0-9_]{1,145}$/.test(job.paymentId) ||
        typeof job.eventType !== "string" || !/^PAYMENT_[A-Z_0-9]+$/.test(job.eventType) ||
        job.storeId !== null) throw Error("INVALID_JOB");
  } else if (!uuid(job.storeId) || job.paymentId !== null || job.eventType !== null) {
    throw Error("INVALID_JOB");
  }
  return job;
}

/** Completion is fenced by a durable lease; failures store only a closed error-code set. */
export async function executeBillingJob(job: BillingJob, deps: {
  perform: (job: BillingJob) => Promise<void>;
  finish: (job: BillingJob, result: JobResult, code: JobCode | null) => Promise<boolean>;
}): Promise<boolean> {
  let result: JobResult = "done", code: JobCode | null = null;
  try { await deps.perform(job); }
  catch (error) { ({ result, code } = classifyJobFailure(job.kind, error)); }
  if (!(await deps.finish(job, result, code))) throw Error("BILLING_LEASE_LOST");
  return result === "done";
}

export function canReconcileUpgradeCancellations(environment: string) {
  return environment === "sandbox";
}

export function billingControls(env: Record<string,string|undefined> = process.env) {
  const configured = !!env.ASAAS_PLATFORM_ACCOUNT_ID && !!env.ASAAS_PLATFORM_WALLET_ID;
  return {
    admit: configured,
    drain: configured && env.BILLING_DURABLE_DRAIN_ENABLED !== "false",
    reconcile: env.BILLING_RECONCILE_ENABLED !== "false",
    effects: env.BILLING_EXTERNAL_EFFECTS_ENABLED === "true",
    maintenance: env.BILLING_MAINTENANCE_ENABLED !== "false",
    newContracts: env.BILLING_NEW_CONTRACTS_ENABLED !== "false",
    configured,
    configurationPresent: !!env.ASAAS_PLATFORM_ACCOUNT_ID || !!env.ASAAS_PLATFORM_WALLET_ID,
  };
}


export function canCreateCommercialQuote(environment: string, env: Record<string, string | undefined> = process.env) {
  const controls = billingControls(env);
  const canonical = env.BILLING_CANONICAL_BUNDLE_ENABLED === "true";
  if (!controls.configured || !controls.drain || !controls.reconcile) return false;
  if (environment === "sandbox") return canonical && controls.newContracts;
  return environment === "production" &&
    (env.BILLING_CONTROLLED_INITIAL_SALE_ENABLED === "true" ||
      (canonical && controls.newContracts && env.BILLING_COMMERCIAL_GATEWAY_PRODUCTION_ENABLED === "true")) &&
    (env.ASAAS_WEBHOOK_TOKEN?.length ?? 0) >= 24;
}
