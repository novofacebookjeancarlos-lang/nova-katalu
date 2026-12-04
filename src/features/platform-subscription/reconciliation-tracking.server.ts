import { adminDb, asaasEnvironment } from "../../lib/asaas.server";

export async function trackAsaasRetry(payment: string, observation: string, recovered: boolean) {
  try {
    await adminDb().rpc("track_asaas_webhook_retry", {
      billing_environment: asaasEnvironment(), payment, observation, recovered,
    }).abortSignal(AbortSignal.timeout(1000));
  } catch {
    // Tracking is independent of the provider's retry and payment processing.
  }
}
