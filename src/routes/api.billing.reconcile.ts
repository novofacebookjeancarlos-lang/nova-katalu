import { timingSafeEqual } from "node:crypto";
import { createFileRoute } from "@tanstack/react-router";
import { adminDb, asaas, settle, type Charge } from "../lib/asaas.server";
export const Route = createFileRoute("/api/billing/reconcile")({
  server: { handlers: { POST: async ({ request }) => {
    const expected = Buffer.from(process.env.BILLING_JOB_TOKEN ?? "");
    const supplied = Buffer.from(request.headers.get("x-billing-job-token") ?? "");
    if (expected.length < 24 || expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) return new Response(null, { status: 401 });
    const { data, error } = await adminDb().from("subscriptions").select("provider_id").not("provider_id", "is", null).order("store_id");
    if (error) return new Response(null, { status: 503 });
    let failures = 0;
    for (const row of data) {
      try {
        let offset = 0;
        let more = true;
        while (more) {
          const observedAt = new Date().toISOString();
          const page = await asaas<{ data: Charge[]; hasMore: boolean }>(`/subscriptions/${encodeURIComponent(row.provider_id)}/payments?limit=100&offset=${offset}`);
          for (const charge of page.data) {
            if (charge.subscription !== row.provider_id) throw new Error("Assinatura divergente.");
            await settle(`reconcile:${charge.id}:${charge.status}`, charge, observedAt);
          }
          offset += page.data.length;
          more = page.hasMore && page.data.length > 0;
        }
      } catch { failures++; }
    }
    return Response.json({ checked: data.length, failures }, { status: failures ? 503 : 200, headers: { "Cache-Control": "no-store" } });
  } } },
});
