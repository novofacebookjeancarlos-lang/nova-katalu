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

