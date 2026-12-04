import { timingSafeEqual } from "node:crypto";

export type AsaasEvent = { id: string; event: string; paymentId: string };
export function parseAsaasEvent(input: unknown): AsaasEvent | null {
  if (!input || typeof input !== "object") throw Error("INVALID_EVENT");
  const body = input as { id?: unknown; event?: unknown; payment?: { id?: unknown } };
  if (typeof body.id !== "string" || !/^[\x21-\x7e]{1,150}$/.test(body.id) ||
      /^(reconcile|trial|cancel-snapshot):/.test(body.id) ||
      typeof body.event !== "string" || !/^[A-Z][A-Z_0-9]{0,99}$/.test(body.event))
    throw Error("INVALID_EVENT");
  if (!body.event.startsWith("PAYMENT_")) return null;
  const paymentId = body.payment?.id;
  if (typeof paymentId !== "string" || !/^pay_[a-zA-Z0-9_]{1,145}$/.test(paymentId))
    throw Error("INVALID_EVENT");
  return { id: body.id, event: body.event, paymentId };
}

export async function receiveAsaasWebhook(request: Request, expectedToken: string,
    readBody: (request: Request) => Promise<unknown>, accept: (event: AsaasEvent) => Promise<void>,
    isTooLarge: (error: unknown) => boolean = () => false): Promise<Response> {
  const expected = Buffer.from(expectedToken);
  const supplied = Buffer.from(request.headers.get("asaas-access-token") ?? "");
  if (expected.length < 24 || expected.length !== supplied.length || !timingSafeEqual(expected, supplied))
    return new Response(null, { status: 401 });
  let event: AsaasEvent | null;
  try { event = parseAsaasEvent(await readBody(request)); }
  catch (error) { return new Response(null, { status: isTooLarge(error) ? 413 : 400 }); }
  // Eventos não financeiros são descartados deliberadamente: nenhuma regra deste endpoint se aplica.
  if (event === null) return new Response(null, { status: 200 });
  try {
    await accept(event);
    return new Response(null, { status: 200 });
  } catch {
    // Nunca devolver sucesso antes de persistência ou processamento comprovado.
    return new Response(null, { status: 503 });
  }
}
