import { createHmac, timingSafeEqual } from "node:crypto";

/** Official MP manifest: id:[data.id];request-id:[x-request-id];ts:[ts]; */
export function validateMercadoPagoWebhook(
  signature: string | null, requestId: string | null, dataId: string | null,
  secret: string | undefined,
): boolean {
  if (!secret || secret.length < 16 || !signature || !requestId || !dataId ||
      requestId.length > 180 || dataId.length > 130 || signature.length > 240 ||
      !/^[a-zA-Z0-9_-]{1,130}$/.test(dataId)) return false;
  const tokens = Object.fromEntries(signature.split(",").map(part => {
    const index = part.indexOf("=");
    return index < 1 ? ["", ""] : [part.slice(0,index).trim(),part.slice(index+1).trim()];
  }));
  if (!/^\d{10,16}$/.test(tokens.ts ?? "") || !/^[0-9a-f]{64}$/i.test(tokens.v1 ?? ""))
    return false;
  const manifest = "id:"+dataId.toLowerCase()+";request-id:"+requestId+";ts:"+tokens.ts+";";
  const expected = createHmac("sha256",secret).update(manifest).digest();
  const received = Buffer.from(tokens.v1, "hex");
  return received.length === expected.length && timingSafeEqual(expected,received);
}

export type MPStatus = "paid" | "pending" | "failed" | "refunded" | "disputed";
export function mapMercadoPagoPaymentStatus(status: unknown): MPStatus {
  switch (status) {
    case "approved": return "paid";
    case "refunded": return "refunded";
    case "charged_back": return "disputed";
    case "rejected":
    case "cancelled": return "failed";
    default: return "pending";
  }
}
