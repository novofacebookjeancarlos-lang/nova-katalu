type Routine = "billing" | "bulk-ai" | "google-feed" | "bling" | "accountant";
type Result = "ok" | "failed" | "partial";
type Category = "configuration" | "http" | "transport" | "environment" | "rpc" | "reported_failure" | "exception" | "account_verification" | "schema" | "paused" | "queue" | "pagination";
type Outcome = { result: Result; category?: Category; httpStatus?: number };
export type BillingTrace = { correlationId: string; routine: Routine };
export const billingTrace = (routine: Routine, candidate?: string | null): BillingTrace => ({
  routine,
  correlationId: candidate && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(candidate) ? candidate : crypto.randomUUID(),
});
const known: Readonly<Record<string, Category>> = {
  BILLING_ACCOUNT_NOT_VERIFIED: "account_verification",
  BILLING_DURABLE_SCHEMA_MISMATCH: "schema",
  BILLING_COMMERCIAL_SCHEMA_MISMATCH: "schema",
  BILLING_INBOX_SCHEMA_MISMATCH: "schema",
  BILLING_DRAIN_PAUSED: "paused",
  BILLING_QUEUE_UNAVAILABLE: "queue",
  SCAN_UNAVAILABLE: "queue",
  SCAN_UNCERTAIN: "pagination",
};
function safeCategory(error: unknown, fallback: Category): Category {
  const message = error instanceof Error ? error.message : "";
  return Object.hasOwn(known, message) ? known[message] : fallback;
}
export function reportBillingStep(trace: BillingTrace, stage: string, start: number, outcome: Outcome) {
  const record = {
    event: "scheduled_job", correlationId: trace.correlationId, routine: trace.routine,
    stage, durationMs: Math.max(0, Date.now() - start), result: outcome.result,
    category: outcome.category, httpStatus: outcome.httpStatus,
    recoveryRequired: outcome.result !== "ok",
  };
  // Never log an error, request, response body, provider identity or job payload.
  if (outcome.result === "ok") console.info(JSON.stringify(record));
  else console.warn(JSON.stringify(record));
}
export const failureCountOutcome = (failed: number, done = 0): Outcome =>
  failed ? { result: done ? "partial" : "failed", category: "reported_failure" } : { result: "ok" };
export async function observeBillingStep<T>(trace: BillingTrace, stage: string, work: () => PromiseLike<T>,
  assess: (value: T) => Outcome, fallback: Category = "exception"): Promise<T> {
  const start = Date.now();
  try {
    const value = await work();
    reportBillingStep(trace, stage, start, assess(value));
    return value;
  } catch (error) {
    reportBillingStep(trace, stage, start, { result: "failed", category: safeCategory(error, fallback) });
    throw error;
  }
}
export type ScheduledJob = { name: Routine; path: string; header: string; token?: string; enabled: boolean };
export async function runScheduledJob(job: ScheduledJob, correlationId: string, dispatch: (request: Request) => Response | PromiseLike<Response>) {
  const trace = billingTrace(job.name, correlationId);
  const start = Date.now();
  if (!job.token || job.token.length < 24) {
    reportBillingStep(trace, "configuration", start, { result: "failed", category: "configuration" });
    throw Error("Scheduled job configuration unavailable");
  }
  const response = await observeBillingStep(trace, "internal_http", async () => dispatch(new Request("https://kataluu.com.br" + job.path, {
    method: "POST", headers: { [job.header]: job.token!, "x-katalu-cron-correlation": trace.correlationId },
  })), r => ({ result: r.ok ? "ok" : "failed", category: r.ok ? undefined : "http", httpStatus: r.status }), "transport");
  if (!response.ok) throw Error("Scheduled job HTTP failure");
}
