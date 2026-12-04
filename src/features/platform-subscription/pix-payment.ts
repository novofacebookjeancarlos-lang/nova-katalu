export type PixPayment = {
  id: string;
  amountCents: number;
  dueOn: string;
  encodedImage: string;
  payload: string;
  expirationDate: string;
};

export function pixExpiresAt(value: string) {
  // Asaas returns unzoned timestamps in Brasília time.
  const normalized = value.replace(" ", "T");
  return Date.parse(/(?:Z|[+-]\d\d:\d\d)$/i.test(normalized) ? normalized : normalized + "-03:00");
}

/** Shared validation of the provider's QR response. No economic confirmation. */
export function validPixQr(value: unknown, now = Date.now()): value is Pick<PixPayment,"encodedImage"|"payload"|"expirationDate"> {
  if (!value || typeof value !== "object") return false;
  const qr=value as Record<string,unknown>;
  return typeof qr.encodedImage==="string" && qr.encodedImage.length<=500000 &&
    /^iVBORw0KGgo[A-Za-z0-9+/]+=*$/.test(qr.encodedImage) &&
    typeof qr.payload==="string" && qr.payload.length<=4096 && qr.payload.startsWith("000201") &&
    typeof qr.expirationDate==="string" && pixExpiresAt(qr.expirationDate)>now;
}
