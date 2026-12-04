import type { SupabaseClient } from "@supabase/supabase-js";
import { adminDb, asaasEnvironment, type AsaasEnvironment } from "../../lib/asaas.server.ts";
import { assertBillingEnvironment, assertDurableBillingSchema } from "./billing-environment.server.ts";
import { processAsaasEvent } from "./asaas-event-processing.server.ts";
import type { AsaasEvent } from "./asaas-webhook-contract.ts";
import { durableBillingEnabled, executeBillingJob, validateBillingJob, type BillingJobKind } from "./billing-durable-policy.ts";
import { syncDomainRoute } from "../custom-domain/domain-routing.server.ts";
import { syncGoogleFeed } from "../google-feed/feed-storage.server.ts";

export async function acceptAsaasEvent(event: AsaasEvent): Promise<void> {
  if (!durableBillingEnabled()) return processAsaasEvent(event);
  const db = adminDb(), environment = asaasEnvironment();
  await assertBillingEnvironment(db, environment);
  await assertDurableBillingSchema(db);
  const { data, error } = await db.rpc("billing_enqueue_asaas", {
    p_environment: environment, p_event_key: event.id, p_event_type: event.event, p_payment_id: event.paymentId,
  });
  // No fallback: a missing proposal/schema or DB outage MUST NOT acknowledge an event.
  if (error || data !== true) throw Error("BILLING_INBOX_UNAVAILABLE");
}

async function drainKind(db: SupabaseClient, environment: AsaasEnvironment, kind: BillingJobKind) {
  let failures = 0;
  // Bounded work; claim exactly one at a time, independently per queue kind.
  for (let n = 0; n < 5; n++) {
    const { data, error } = await db.rpc("billing_claim_job", { p_environment: environment, p_kind: kind });
    if (error) throw Error("BILLING_QUEUE_UNAVAILABLE");
    if (data === null) break;
    const job = validateBillingJob(data, kind);
    const done = await executeBillingJob(job, {
      perform: async current => {
        if (current.kind === "payment") {
          await processAsaasEvent({ id: current.eventKey, event: current.eventType!, paymentId: current.paymentId! });
        } else if (current.kind === "domain") {
          if (process.env.KATALU_CUSTOM_DOMAINS_ENABLED === "true")
            await syncDomainRoute(db, current.storeId!);
        } else {
          await syncGoogleFeed(db, current.storeId!);
        }
      },
      finish: async (current, result, code) => {
        const { data, error } = await db.rpc("billing_finish_job", {
          p_environment: environment, p_job: current.id, p_lease: current.leaseId, p_result: result, p_code: code,
        });
        return !error && data === true;
      },
    });
    if (!done) failures++;
  }
  return failures;
}

export async function drainBillingQueue(db: SupabaseClient, environment: AsaasEnvironment) {
  if (!durableBillingEnabled()) return 0;
  await assertBillingEnvironment(db, environment);
  await assertDurableBillingSchema(db);
  const kinds: BillingJobKind[] = ["payment", "domain", "google_feed"];
  const results = await Promise.allSettled(kinds.map(kind => drainKind(db, environment, kind)));
  return results.reduce((total, r) => total + (r.status === "fulfilled" ? r.value : 1), 0);
}
