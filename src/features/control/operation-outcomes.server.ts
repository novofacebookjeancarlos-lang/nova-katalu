import { adminDb } from "../../lib/asaas.server";

type Operation = "catalog_order" | "storefront_checkout" | "shipping_quote" | "asaas_webhook" | "mercadopago_webhook";

export async function recordOperationOutcome(operation: Operation, outcome: "rejected" | "limited" | "error") {
  try {
    await adminDb().rpc("record_control_outcome", {
      operation_name: operation, outcome_name: outcome,
    }).abortSignal(AbortSignal.timeout(1000));
  } catch {
    // Operational counters must not affect the checkout or provider's response.
  }
}

export async function observeOperation(operation: Operation, handle: () => Promise<Response>) {
  const response = await handle();
  if (response.status === 409 || response.status === 422) await recordOperationOutcome(operation, "rejected");
  else if (response.status === 429) await recordOperationOutcome(operation, "limited");
  else if (response.status >= 500) await recordOperationOutcome(operation, "error");
  return response;
}
