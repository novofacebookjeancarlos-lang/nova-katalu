/**
 * Product scope for the simplified commercial launch.
 * Visibility is not authorization: API and worker enforcement must also
 * consume this policy before the stand-by rollout is considered complete.
 * Custom domains, Mercado Pago and Melhor Envio remain in the core.
 */
export const standbyFeatures = [
  "ai", "bulk_ai", "marketplaces", "bling", "erp_export", "google_feed",
] as const;

export type StandbyFeature = (typeof standbyFeatures)[number];

export function isFeatureVisible(feature: string): boolean {
  return !standbyFeatures.some(disabled => disabled === feature);
}

/** Only quantity expansions are offered as paid extras in the core. */
export function isPaidExpansionVisible(offer: { kind: string; code: string; private: boolean }): boolean {
  return !offer.private && offer.kind === "expansion" && (
    offer.code === "expansion.products.plus100" || offer.code === "expansion.photos.plus5"
  );
}

/** Billing account multiplexes optional services with core financial reads. */
const optionalAccountQueries: Readonly<Record<string, StandbyFeature>> = {
  bling: "bling", bling_callback: "bling", bling_sync_job: "bling",
  accountant: "erp_export", accountant_report: "erp_export",
  accountant_job: "erp_export", erp_export: "erp_export",
  google_feed: "google_feed", google_feed_job: "google_feed",
};

export function isBillingAccountInScope(params: URLSearchParams): boolean {
  return Object.entries(optionalAccountQueries).every(([key, feature]) =>
    !params.has(key) || isFeatureVisible(feature));
}

export function featureStandbyResponse(): Response {
  return Response.json({code: "FEATURE_STANDBY", message: "Recurso indisponível."}, {
    status: 404, headers: {"Cache-Control": "no-store"},
  });
}

// Partner provisioning keeps identity setup and existing cancellation rights.
export function merchantSelfServiceAllowed(action: unknown): boolean {
  return action === "ensureStore" || action === "lifetimeStatus" || action === "lifetimeRequest" || action === "cancel" ||
    action === "cancelPlan" || action === "cancelTrialBilling";
}
