import { timingSafeEqual } from "node:crypto";

export type AsaasEvent = { id: string; event: string; paymentId: string; accountId?: string };
export function parseAsaasEvent(input: unknown): AsaasEvent | null {
  if (!input || typeof input !== "object") throw Error("INVALID_EVENT");
  const body = input as { id?: unknown; event?: unknown; payment?: { id?: unknown }; account?: { id?: unknown } };
  if (typeof body.id !== "string" || !/^[\x21-\x7e]{1,150}$/.test(body.id) ||
      /^(reconcile|trial|cancel-snapshot|scan-v2|replay-v2|poll-v3|asaas):/.test(body.id) ||
      typeof body.event !== "string" || !/^[A-Z][A-Z_0-9]{0,99}$/.test(body.event))
    throw Error("INVALID_EVENT");
  if (!body.event.startsWith("PAYMENT_")) return null;
  const paymentId = body.payment?.id;
  if (typeof paymentId !== "string" || !/^pay_[a-zA-Z0-9_]{1,145}$/.test(paymentId))
    throw Error("INVALID_EVENT");
  const accountId=body.account?.id;
  if (accountId!==undefined && (typeof accountId!=="string" || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(accountId)))
    throw Error("INVALID_ACCOUNT");
  return { id: body.id, event: body.event, paymentId, ...(typeof accountId==="string"?{accountId:accountId.toLowerCase()}:{}) };
}

export type WebhookFailureStage = "authentication" | "payload" | "admission";

export async function receiveAsaasWebhook(request: Request, expectedToken: string,
    readBody: (request: Request) => Promise<unknown>, accept: (event: AsaasEvent) => Promise<void>,
    isTooLarge: (error: unknown) => boolean = () => false,
    reportFailure: (stage: WebhookFailureStage, status: number, error?: unknown) => void = () => {}): Promise<Response> {
  const expected = Buffer.from(expectedToken);
  const supplied = Buffer.from(request.headers.get("asaas-access-token") ?? "");
  if (expected.length < 24 || expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) {
    reportFailure("authentication", 401, expected.length < 24 ? Error("BILLING_WEBHOOK_CONFIGURATION") : undefined);
    return new Response(null, { status: 401 });
  }
  let event: AsaasEvent | null;
  try { event = parseAsaasEvent(await readBody(request)); }
  catch (error) {
    const status = isTooLarge(error) ? 413 : 400;
    reportFailure("payload", status, error);
    return new Response(null, { status });
  }
  // Eventos não financeiros são descartados deliberadamente: nenhuma regra deste endpoint se aplica.
  if (event === null) return new Response(null, { status: 200 });
  try {
    await accept(event);
    return new Response(null, { status: 200 });
  } catch (error) {
    reportFailure("admission", 503, error);
    // Nunca devolver sucesso antes de persistência ou processamento comprovado.
    return new Response(null, { status: 503 });
  }
}

/** Re-read Asaas on every delivery: the webhook event type is never an economic fact. */
export async function routeAsaasPayment<T extends {id: string; subscription?: string}>(event: AsaasEvent, deps: {
  readPayment: (id: string) => Promise<T>;
  applyTopup: (charge: T) => Promise<boolean>;
  verifySubscription: (id: string) => Promise<boolean>;
  settle: (id: string, charge: T) => Promise<void>;
}): Promise<void> {
  const charge = await deps.readPayment(event.paymentId);
  if (charge.id !== event.paymentId) throw Error("BILLING_IDENTITY_MISMATCH");
  if (await deps.applyTopup(charge)) return;
  if (!charge.subscription || !await deps.verifySubscription(charge.subscription))
    throw Error("BILLING_UNLINKED_PAYMENT");
  await deps.settle(event.id, charge);
}
