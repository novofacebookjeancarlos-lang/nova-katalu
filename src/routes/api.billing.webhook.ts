import { readBoundedJson, RequestBodyTooLarge } from "../lib/bounded-json.server";
import { trackAsaasRetry } from "../features/platform-subscription/reconciliation-tracking.server";
import { observeOperation } from "../features/control/operation-outcomes.server";
import {handleAITopup} from "../features/merchant-ai/topups.server";
import { timingSafeEqual } from "node:crypto";
import { createFileRoute } from "@tanstack/react-router";
import { asaas, isPlatformCharge, mapStatus, settle, type Charge } from "../lib/asaas.server";
export const Route = createFileRoute("/api/billing/webhook")({
  server: { handlers: { POST: async ({ request }) => {
    return observeOperation("asaas_webhook", async()=>{
    const expected = Buffer.from(process.env.ASAAS_WEBHOOK_TOKEN ?? "");
    const supplied = Buffer.from(request.headers.get("asaas-access-token") ?? "");
    if (expected.length < 24 || expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) return new Response(null, { status: 401 });
    let paymentId: string | undefined;
    const observedAt = new Date().toISOString();
    try {
      let body: {id?:unknown;event?:unknown;payment?:{id?:unknown}} | null;
      try { body=await readBoundedJson(request) as typeof body; }
      catch(error){ return new Response(null,{status:error instanceof RequestBodyTooLarge?413:400}); }
      if (typeof body?.id !== "string" || body.id.length>150 || typeof body.event !== "string") return new Response(null, { status: 400 });
      if (!body.event.startsWith("PAYMENT_")) return new Response(null, { status: 204 });
      const id = body.payment?.id;
      if (typeof id !== "string" || !/^pay_[a-zA-Z0-9_]{1,145}$/.test(id)) return new Response(null, { status: 400 });
      paymentId = id;
      const charge = await asaas<Charge>(`/payments/${paymentId}`);
      if (charge.id !== paymentId) {
        await trackAsaasRetry(paymentId, observedAt, false);
        return new Response(null, { status: 502 });
      }
      if (!(await handleAITopup(charge)) && charge.subscription && await isPlatformCharge(charge.subscription)) {
        await settle(body.id, charge, observedAt);
        if (!mapStatus(charge.status)) return new Response(null, { status: 204 });
      }
      await trackAsaasRetry(paymentId, observedAt, true);
      return new Response(null, { status: 204 });
    } catch {
      if (paymentId) await trackAsaasRetry(paymentId, observedAt, false);
      return new Response(null, { status: 503 });
    }
    });
  } } },
});
