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
