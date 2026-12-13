import { useEffect, useState } from "react";

import { normalizePublicOffer, type PublicStoreOffer } from "../../../storefront-checkout/offer-contract";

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
