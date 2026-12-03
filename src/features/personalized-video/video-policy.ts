import { pricingConfig } from "../platform-subscription/personalized-pricing/pricing.config.ts";

export const maxVideoSeconds = pricingConfig.video.maxDurationSeconds;
export const maxVideoBytes = 25 * 1024 * 1024; // conservative initial basic POST limit; not a Stream restriction.
export const uploadLifetimeMs = 20 * 60 * 1000;
export const playbackLifetimeSeconds = 120;
export const billableSecondsPerEquivalentView = Math.ceil(maxVideoSeconds / pricingConfig.video.streamCosts.segmentSeconds) *
  pricingConfig.video.streamCosts.segmentSeconds;

export function validateVideoFile(input: { size: number; durationSeconds: number; type: string }) {
  if (!["video/mp4","video/quicktime","video/webm"].includes(input.type) ||
      !Number.isSafeInteger(input.size) || input.size <= 0 || input.size > maxVideoBytes)
    throw new Error("Envie um vídeo MP4, MOV ou WebM de até 25 MB.");
  if (!Number.isFinite(input.durationSeconds) || input.durationSeconds <= 0 || input.durationSeconds > maxVideoSeconds)
    throw new Error("O vídeo deve ter até 10 segundos.");
}

export function occupiedSlots(statuses: readonly string[]) {
  // rejected/deleting still occupy a slot until remote deletion is confirmed.
  return statuses.filter(status => status !== "deleted").length;
}

export function deliveryEquivalentViews(seconds: number) {
  if (!Number.isSafeInteger(seconds) || seconds < 0) throw new Error("Entrega não conciliada.");
  return Math.ceil(seconds / billableSecondsPerEquivalentView);
}

export type PlaybackState = {
  allowed: boolean; ready: boolean; nowSeconds: number; cycleEndSeconds: number;
  maxViews: number; officialDeliveredSeconds: number; estimatesSinceOfficialCutoff: number;
  analyticsAvailable: boolean;
};

/** Server input only. Not a guarantee of exact views or spend; issuance must be atomically reserved. */
export function playbackDecision(state: PlaybackState) {
  const { allowed, ready, nowSeconds, cycleEndSeconds, maxViews, officialDeliveredSeconds,
    estimatesSinceOfficialCutoff, analyticsAvailable } = state;
  if (!allowed || !ready || !analyticsAvailable || !Number.isSafeInteger(nowSeconds) ||
      !Number.isSafeInteger(cycleEndSeconds) || nowSeconds >= cycleEndSeconds ||
      !Number.isSafeInteger(maxViews) || maxViews <= 0 ||
      !Number.isSafeInteger(estimatesSinceOfficialCutoff) || estimatesSinceOfficialCutoff < 0)
    return { mode: "cover" as const };
  const consumed = deliveryEquivalentViews(officialDeliveredSeconds) + estimatesSinceOfficialCutoff;
  if (consumed >= maxViews) return { mode: "cover" as const };
  return { mode: "video" as const, expiresAt: Math.min(nowSeconds + playbackLifetimeSeconds,cycleEndSeconds), consumed };
}
