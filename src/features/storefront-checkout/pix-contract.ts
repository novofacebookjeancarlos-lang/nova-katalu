/** Only accepts a persisted, server-resolved purchase. Never parse this type from a public request. */
export type PixPurchase = {
  id: string;
  buyer_email: string;
  total_cents: number;
  shipping_cents: number;
  discount_cents?: number;
  items: { quantity: number; price_cents: number }[];
};
export type PixDocument = { type: "CPF" | "CNPJ"; number: string };

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const maxCents = 2147483647;
function validCents(value: number) {
  return Number.isSafeInteger(value) && value >= 0 && value <= maxCents;
}

/** Recheck the stored snapshot, independent of any amount displayed by the UI. */
export function pixPaymentPayload(order: PixPurchase, document: PixDocument, base: string) {
  if (!uuid.test(order.id) || !Array.isArray(order.items) || order.items.length < 1 ||
      order.items.length > 50 || !validCents(order.total_cents) || order.total_cents < 1 ||
      !validCents(order.shipping_cents)) throw new Error("Pedido inválido.");
  let subtotal = 0;
  for (const line of order.items) {
    if (!validCents(line.price_cents) || !Number.isSafeInteger(line.quantity) ||
        line.quantity < 1 || line.quantity > 999) throw new Error("Item inválido.");
    subtotal += line.price_cents * line.quantity;
    if (!validCents(subtotal)) throw new Error("Subtotal inválido.");
  }
  const discount = order.discount_cents ?? 0;
  if (!validCents(discount) || discount >= subtotal ||
      subtotal - discount + order.shipping_cents !== order.total_cents)
    throw new Error("Total do pedido divergente.");
  if (!document || (document.type !== "CPF" && document.type !== "CNPJ") ||
      typeof document.number !== "string" ||
      !(document.type === "CPF" ? /^\d{11}$/ : /^\d{14}$/).test(document.number))
    throw new Error("Documento inválido.");
  if (typeof order.buyer_email !== "string" || order.buyer_email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(order.buyer_email)) throw new Error("E-mail inválido.");
  const url = new URL(base);
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash)
    throw new Error("URL de notificação inválida.");
  return {
    transaction_amount: order.total_cents / 100,
    payment_method_id: "pix" as const,
    description: "Pedido " + order.id,
    external_reference: order.id,
    notification_url: url.origin + "/api/storefront/mp-webhook",
    payer: { email: order.buyer_email, identification: { type: document.type, number: document.number } },
  };
}

/** Expose only fields needed to display a pending payment, not the raw gateway response. */
export function pendingPixDisplay(payment: {
  id: string | number; status: string; payment_method_id?: string;
  date_of_expiration?: string;
  point_of_interaction?: { transaction_data?: { qr_code?: string; qr_code_base64?: string } };
}) {
  const id = String(payment.id);
  const data = payment.point_of_interaction?.transaction_data;
  const code = data?.qr_code;
  const image = data?.qr_code_base64;
  if (!/^\d{1,24}$/.test(id) || payment.status !== "pending" ||
      payment.payment_method_id !== "pix" || typeof code !== "string" ||
      code.length < 20 || code.length > 4096 || !code.startsWith("000201") ||
      typeof image !== "string" || image.length > 1500000 ||
      !/^iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/.test(image) ||
      typeof payment.date_of_expiration !== "string" ||
      !Number.isFinite(Date.parse(payment.date_of_expiration)))
    throw new Error("Resposta Pix inválida ou não pendente.");
  return { paymentId: id, qrCode: code, qrCodeBase64: image, expiresAt: payment.date_of_expiration };
}
