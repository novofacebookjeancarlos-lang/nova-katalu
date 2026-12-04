import { observeOperation } from "../features/control/operation-outcomes.server";
import {handleAITopup} from "../features/merchant-ai/topups.server";
import { timingSafeEqual } from "node:crypto";
import { createFileRoute } from "@tanstack/react-router";
import { asaas, isPlatformCharge, settle, type Charge } from "../lib/asaas.server";
export const Route = createFileRoute("/api/billing/webhook")({
  server: { handlers: { POST: async ({ request }) => {
    return observeOperation("asaas_webhook", async()=>{
    const expected = Buffer.from(process.env.ASAAS_WEBHOOK_TOKEN ?? "");
    const supplied = Buffer.from(request.headers.get("asaas-access-token") ?? "");
    if (expected.length < 24 || expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) return new Response(null, { status: 401 });
    try {
      const body = await request.json();
      if (typeof body.id !== "string" || typeof body.event !== "string") return new Response(null, { status: 400 });
      if (!body.event.startsWith("PAYMENT_")) return new Response(null, { status: 204 });
      const paymentId = body.payment?.id;
      if (typeof paymentId !== "string" || !/^pay_[a-zA-Z0-9_]+$/.test(paymentId)) return new Response(null, { status: 400 });
      const observedAt = new Date().toISOString();
      const charge = await asaas<Charge>(`/payments/${paymentId}`);
      if (charge.id !== paymentId) return new Response(null, { status: 502 });
      if (await handleAITopup(charge)) return new Response(null, { status: 204 });
      if (charge.subscription && await isPlatformCharge(charge.subscription)) {
        await settle(body.id, charge, observedAt);
      }
      return new Response(null, { status: 204 });
    } catch { return new Response(null, { status: 503 }); }
    });
  } } },
});
