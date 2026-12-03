import type { PlanSelection } from "./calculate-plan";
import { decodeSelection, previewStorageKey, restorePreview, storePreview } from "./selection";

export const personalizedPreviewEnabled = import.meta.env.VITE_PERSONALIZED_PLAN_PREVIEW === "true";

export function readPreview(): PlanSelection | undefined {
  if (!personalizedPreviewEnabled || typeof window === "undefined") return;
  const fromUrl = decodeSelection(new URLSearchParams(window.location.search).get("simulacao"));
  if (fromUrl) return fromUrl;
  try { return restorePreview(localStorage.getItem(previewStorageKey), Date.now()); } catch { return; }
}

export function savePreview(selection: PlanSelection): boolean {
  if (!personalizedPreviewEnabled || typeof window === "undefined") return false;
  try {
    localStorage.setItem(previewStorageKey, storePreview(selection, Date.now()));
    return true;
  } catch { return false; }
}
