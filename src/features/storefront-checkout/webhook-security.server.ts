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

/**
 * Disable new checkouts independently from the reception of already-created
 * payments. An environment mismatch is still fatal: we must never reconcile
 * a sandbox payment into a production ledger (or vice versa).
 */
export function canProcessExistingPayment(
  runtime: { environment: string } | null, expectedEnvironment: string,
): boolean {
  return runtime?.environment === expectedEnvironment;
}

type PaymentAttempt = {
  payment_mode: string | null;
  preference_id: string | null;
  creation_started_at: string | null;
  pix_payment_id: string | null;
  card_payment_id: string | null;
};
type PaymentMethod = { payment_method_id?: string; payment_type_id?: string };
/** An unknown/mismatched attempt is not proof that a payment belongs to an order. */
export function paymentMatchesAttempt(
  attempt: PaymentAttempt | null, paymentId: string, payment: PaymentMethod,
): boolean {
  if (!attempt || !/^\d{1,24}$/.test(paymentId)) return false;
  // In-flight Checkout Pro preferences can have been created by MP before
  // our database received the preference ID. Preserve recovery for these
  // attempts: the webhook still validates provider collector, order and total.
  if (attempt.payment_mode === "pro")
    return (typeof attempt.preference_id === "string" && attempt.preference_id.length > 0) ||
      !!attempt.creation_started_at;
  if (!attempt.creation_started_at) return false;
  if (attempt.payment_mode === "pix")
    return payment.payment_method_id === "pix" &&
      (attempt.pix_payment_id === null || attempt.pix_payment_id === paymentId);
  if (attempt.payment_mode === "card")
    return ["credit_card", "debit_card", "prepaid_card"].includes(payment.payment_type_id ?? "") &&
      (attempt.card_payment_id === null || attempt.card_payment_id === paymentId);
  return false;
}
