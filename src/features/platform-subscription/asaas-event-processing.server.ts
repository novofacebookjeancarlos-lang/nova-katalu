import { adminDb, asaas, asaasEnvironment, isPlatformCharge, settle, type Charge } from "../../lib/asaas.server.ts";
import { handleAITopup } from "../merchant-ai/topups.server.ts";
import { assertBillingEnvironment } from "./billing-environment.server.ts";
import { trackAsaasRetry } from "./reconciliation-tracking.server.ts";
import type { AsaasEvent } from "./asaas-webhook-contract.ts";

/** Use only provider snapshots, never payment status/amount from the webhook body. */
export async function processAsaasEvent(event: AsaasEvent): Promise<void> {
  const observedAt = new Date().toISOString();
  try {
    await assertBillingEnvironment(adminDb(), asaasEnvironment());
    const charge = await asaas<Charge>(`/payments/${encodeURIComponent(event.paymentId)}`);
    if (charge.id !== event.paymentId) throw Error("BILLING_IDENTITY_MISMATCH");
    if (!(await handleAITopup(charge))) {
      if (charge.subscription && await isPlatformCharge(charge.subscription))
        await settle(event.id, charge, observedAt);
      else if (typeof charge.externalReference === "string" &&
               /^(katalu-|vitrina-)/.test(charge.externalReference))
        throw Error("BILLING_UNLINKED_PAYMENT");
    }
    await trackAsaasRetry(event.paymentId, observedAt, true);
  } catch (error) {
    await trackAsaasRetry(event.paymentId, observedAt, false);
    throw error;
  }
}
