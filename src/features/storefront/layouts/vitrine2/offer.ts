import { useEffect, useState } from "react";

/** Read-only promotional copy. All financial decisions stay in checkout SQL. */
export type PublicStoreOffer = {
  code: string;
  kind: "percent" | "fixed";
  value: number;
  minimumCents: number;
  firstPurchaseOnly: boolean;
};

export function normalizePublicOffer(value: unknown): PublicStoreOffer | null {
  if (!value || typeof value !== "object") return null;
  const offer = value as Partial<PublicStoreOffer>;
  if (typeof offer.code !== "string" || !/^[A-Z0-9_-]{3,32}$/.test(offer.code) ||
      (offer.kind !== "percent" && offer.kind !== "fixed") ||
      !Number.isSafeInteger(offer.value) || (offer.value ?? 0) <= 0 ||
      (offer.kind === "percent" && offer.value! > 100) ||
      !Number.isSafeInteger(offer.minimumCents) || (offer.minimumCents ?? 0) < 0 ||
      typeof offer.firstPurchaseOnly !== "boolean") return null;
  return offer as PublicStoreOffer;
}

export async function fetchPublicStoreOffer(slug: string, signal?: AbortSignal) {
  if (!/^[a-z0-9](?:[a-z0-9-]{1,62}[a-z0-9])$/.test(slug)) return null;
  const response = await fetch("/api/storefront/offer?slug=" + encodeURIComponent(slug), {
    signal, headers: { Accept: "application/json" }, cache: "no-store",
  });
  if (!response.ok) return null;
  const payload: unknown = await response.json();
  if (!payload || typeof payload !== "object") return null;
  return normalizePublicOffer((payload as { offer?: unknown }).offer);
}

export function usePublicStoreOffer(slug: string, enabled: boolean) {
  const [offer, setOffer] = useState<PublicStoreOffer | null>(null);
  useEffect(() => {
    setOffer(null);
    if (!enabled) return;
    const controller = new AbortController();
    void fetchPublicStoreOffer(slug, controller.signal)
      .then(result => { if (!controller.signal.aborted) setOffer(result); })
      .catch(() => { if (!controller.signal.aborted) setOffer(null); });
    return () => controller.abort();
  }, [slug, enabled]);
  return offer;
}
