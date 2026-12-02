import { asaas, type Charge } from "../../lib/asaas.server.ts";
import { pixExpiresAt, type PixPayment } from "./pix-payment.ts";

export async function loadPixPayment(id: string | undefined, subscription: string, expectedCents?: number): Promise<PixPayment> {
  if (!id || !/^pay_[a-zA-Z0-9_]+$/.test(id)) throw new Error("Cobrança inválida.");
  const charge = await asaas<Charge>(`/payments/${id}`);
  const { value, dueDate, billingType, status } = charge;
  const amountCents = Math.round(value * 100);
  if (charge.id !== id || charge.subscription !== subscription || billingType !== "PIX" ||
      (status !== "PENDING" && status !== "OVERDUE") ||
      !Number.isSafeInteger(amountCents) || amountCents <= 0 ||
      (expectedCents !== undefined && amountCents !== expectedCents) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
    throw new Error("Cobrança Pix indisponível.");
  }

  const qr = await asaas<Pick<PixPayment, "encodedImage" | "payload" | "expirationDate">>(
    `/payments/${id}/pixQrCode`,
  );
  if (typeof qr.encodedImage !== "string" || qr.encodedImage.length > 500_000 ||
      !/^iVBORw0KGgo[A-Za-z0-9+/]+=*$/.test(qr.encodedImage) ||
      typeof qr.payload !== "string" || qr.payload.length > 4096 || !qr.payload.startsWith("000201") ||
      typeof qr.expirationDate !== "string" || !(pixExpiresAt(qr.expirationDate) > Date.now())) {
    throw new Error("QR Code Pix expirado ou indisponível.");
  }

  return { id, amountCents, dueOn: dueDate, encodedImage: qr.encodedImage,
    payload: qr.payload, expirationDate: qr.expirationDate };
}
