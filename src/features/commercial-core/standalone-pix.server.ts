import type { asaas, Charge } from "../../lib/asaas.server.ts";
import { centsFromAsaas } from "../platform-subscription/asaas-snapshot.ts";
import { validPixQr, type PixPayment } from "./pix-payment.ts";

export type StandalonePixIntent = {
  customer: string;
  reference: string;
  amountCents: number;
  dueOn: string;
};

const paymentId = /^pay_[a-zA-Z0-9_]+$/;
const products = {
  commercial: {
    reference: /^katalu-commercial-[0-9a-f-]{36}$/,
    description: "Adicionais Katáluu",
  },
  lifetime: {
    reference: /^katalu-lifetime-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/,
    description: "Licença vitalícia Katáluu",
  },
};

function checkPix(payment: Charge, intent: StandalonePixIntent) {
  if (!paymentId.test(payment.id) || payment.deleted || payment.subscription != null ||
      payment.customer !== intent.customer || payment.externalReference !== intent.reference ||
      payment.billingType !== "PIX" || payment.dueDate !== intent.dueOn ||
      centsFromAsaas(payment.value) !== intent.amountCents) {
    throw Error("BILLING_IDENTITY_MISMATCH");
  }
  return payment;
}

/** The caller must hold a durable, single-use claim before creating a charge.
 * An uncertain POST can only be recovered by looking up the original charge. */
export async function issueStandalonePix(
  request: typeof asaas,
  product: keyof typeof products,
  intent: StandalonePixIntent,
  claim: () => Promise<boolean>,
  create: boolean,
  knownId: string | null = null,
) {
  const policy = products[product];
  if (!/^cus_[a-zA-Z0-9_]+$/.test(intent.customer) || !policy.reference.test(intent.reference) ||
      !Number.isSafeInteger(intent.amountCents) || intent.amountCents < 500 ||
      !/^\d{4}-\d{2}-\d{2}$/.test(intent.dueOn)) {
    throw Error("BILLING_PIX_INTENT");
  }
  const fetchPayment = async (id: string) => {
    if (!paymentId.test(id)) throw Error("BILLING_IDENTITY_MISMATCH");
    const payment = checkPix(await request<Charge>("/payments/" + id), intent);
    if (payment.id !== id) throw Error("BILLING_IDENTITY_MISMATCH");
    return payment;
  };
  if (knownId) return fetchPayment(knownId);

  const query = new URLSearchParams({ customer: intent.customer, externalReference: intent.reference, limit: "100" });
  const found = await request<{data: Charge[]; hasMore: boolean}>("/payments?" + query);
  if (!Array.isArray(found.data) || found.hasMore !== false || found.data.length > 1) {
    throw Error("BILLING_PIX_AMBIGUOUS");
  }
  if (found.data.length === 1) return checkPix(found.data[0], intent);
  if (!create || !await claim()) return null;

  const created = checkPix(await request<Charge>("/payments", {
    method: "POST",
    body: JSON.stringify({
      customer: intent.customer,
      externalReference: intent.reference,
      value: intent.amountCents / 100,
      billingType: "PIX",
      dueDate: intent.dueOn,
      description: policy.description,
    }),
  }), intent);
  return fetchPayment(created.id);
}

export async function readPixPayment(request: typeof asaas, payment: Charge): Promise<PixPayment | null> {
  if (payment.status !== "PENDING" && payment.status !== "OVERDUE") return null;
  const result = await request<unknown>("/payments/" + encodeURIComponent(payment.id) + "/pixQrCode");
  if (!validPixQr(result)) throw Error("BILLING_PIX_QR_INVALID");
  return {
    id: payment.id,
    amountCents: centsFromAsaas(payment.value),
    dueOn: payment.dueDate,
    encodedImage: result.encodedImage,
    payload: result.payload,
    expirationDate: result.expirationDate,
  };
}
