import { adminDb, asaas, asaasEnvironment, isPlatformCharge, settle, type Charge } from "../../lib/asaas.server.ts";
import { handleAITopup } from "../merchant-ai/topups.server.ts";
import { assertBillingEnvironment } from "./billing-environment.server.ts";
import { trackAsaasRetry } from "./reconciliation-tracking.server.ts";
import { routeAsaasPayment, type AsaasEvent } from "./asaas-webhook-contract.ts";

/** Use only provider snapshots, never payment status/amount from the webhook body. */
export async function processAsaasEvent(event: AsaasEvent): Promise<void> {
  const observedAt = new Date().toISOString();
  try {
    await assertBillingEnvironment(adminDb(), asaasEnvironment());
    await routeAsaasPayment<Charge>(event, {
      readPayment: id => asaas<Charge>(`/payments/${encodeURIComponent(id)}`),
      applyTopup: handleAITopup,
      verifySubscription: isPlatformCharge,
      settle: (id, charge) => settle(id, charge, observedAt),
    });
    await trackAsaasRetry(event.paymentId, observedAt, true);
  } catch (error) {
    await trackAsaasRetry(event.paymentId, observedAt, false);
    throw error;
  }
}
