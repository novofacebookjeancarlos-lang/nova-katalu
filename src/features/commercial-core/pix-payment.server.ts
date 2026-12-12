import { asaas, type Charge } from "../../lib/asaas.server.ts";
import { validPixQr, type PixPayment } from "./pix-payment.ts";
import { centsFromAsaas } from "../platform-subscription/asaas-snapshot.ts";

export async function loadPixPayment(id: string | undefined, subscription: string, expectedCents?: number): Promise<PixPayment> {
  if (!id || !/^pay_[a-zA-Z0-9_]+$/.test(id)) throw new Error("Cobrança inválida.");
  const charge = await asaas<Charge>(`/payments/${id}`);
  const { value, dueDate, billingType, status } = charge;
  const amountCents = centsFromAsaas(value);
  if (charge.id !== id || charge.subscription !== subscription || billingType !== "PIX" ||
      (status !== "PENDING" && status !== "OVERDUE") ||
      (expectedCents !== undefined && amountCents !== expectedCents) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
    throw new Error("Cobrança Pix indisponível.");
  }

  const qr = await asaas<Pick<PixPayment, "encodedImage" | "payload" | "expirationDate">>(
    `/payments/${id}/pixQrCode`,
  );
  if (!validPixQr(qr)) {
    throw new Error("QR Code Pix expirado ou indisponível.");
  }

  return { id, amountCents, dueOn: dueDate, encodedImage: qr.encodedImage,
    payload: qr.payload, expirationDate: qr.expirationDate };
}
