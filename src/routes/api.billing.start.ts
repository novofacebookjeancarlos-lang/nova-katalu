import { createFileRoute } from "@tanstack/react-router";
import { adminDb, asaas, type Charge } from "../lib/asaas.server";

type RemoteSubscription = { id: string; customer: string; externalReference: string };
const respond = (status: number, message: string, invoice?: string) => Response.json({ message, invoice }, { status, headers: { "Cache-Control": "no-store" } });

export const Route = createFileRoute("/api/billing/start")({
  server: { handlers: { POST: async ({ request }) => {
    try {
      const token = request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];
      if (!token) return respond(401, "Entre para continuar.");
      const db = adminDb();
      const { data: session } = await db.auth.getUser(token);
      if (!session.user) return respond(401, "Entre para continuar.");
      const { slug, customerId } = await request.json();
      if (typeof slug !== "string" || typeof customerId !== "string" || !/^cus_[a-zA-Z0-9_]+$/.test(customerId)) return respond(400, "Informe a loja e o cliente sandbox.");
      const { data: shop } = await db.from("stores").select("id").eq("owner_id", session.user.id).eq("slug", slug).maybeSingle();
      if (!shop) return respond(404, "Loja não encontrada no seu painel.");
      const customer = await asaas<{ id: string; externalReference?: string }>(`/customers/${customerId}`);
      if (customer.id !== customerId || customer.externalReference !== shop.id) return respond(409, "Vincule o cliente fictício ao UUID da loja no Asaas sandbox.");
      const cents = Number(process.env.MONTHLY_CENTS ?? 2990);
      if (!Number.isSafeInteger(cents) || cents <= 0) return respond(503, "Preço de teste inválido.");
      const { error: upsertError } = await db.from("subscriptions").upsert({ store_id: shop.id, monthly_cents: cents }, { onConflict: "store_id", ignoreDuplicates: true });
      if (upsertError) throw upsertError;
      const { data: local, error: readError } = await db.from("subscriptions").select("*").eq("store_id", shop.id).single();
      if (readError) throw readError;
      if (local.canceled_at) return respond(409, "Assinatura cancelada. A reativação ainda exige operação assistida.");
      if (local.customer_ref && local.customer_ref !== customerId) return respond(409, "Esta loja já tem um cliente de cobrança vinculado.");

      let provider = local.provider_id as string | null;
      if (!provider) {
        const reference = `vitrina-${shop.id}`;
        const found = await asaas<{ data: RemoteSubscription[] }>(`/subscriptions?externalReference=${reference}&customer=${customerId}&limit=10`);
        const matching = found.data.filter(item => item.externalReference === reference && item.customer === customerId);
        if (matching.length > 1) return respond(409, "Mais de uma assinatura no provedor. Concilie antes de continuar.");
        provider = matching[0]?.id ?? null;
        if (!provider) {
          // A claimed POST with unknown outcome is recovered by reference on retry.
          const { data: claimed, error } = await db.from("subscriptions").update({ creating_since: new Date().toISOString(), customer_ref: customerId }).eq("store_id", shop.id).is("provider_id", null).is("creating_since", null).select("store_id").maybeSingle();
          if (error) throw error;
          if (!claimed) return respond(409, "A criação está em conciliação. Tente recuperar a cobrança mais tarde.");
          const created = await asaas<RemoteSubscription>("/subscriptions", {
            method: "POST", body: JSON.stringify({ customer: customerId, externalReference: reference, cycle: "MONTHLY", billingType: "PIX", value: local.monthly_cents / 100, nextDueDate: new Intl.DateTimeFormat("fr-CA", { timeZone: "America/Sao_Paulo", dateStyle: "short" }).format(new Date()) }),
          });
          provider = created.id;
        }
        if (!provider || !/^sub_[a-zA-Z0-9_]+$/.test(provider)) throw new Error("Assinatura inválida.");
        const { error } = await db.from("subscriptions").update({ provider_id: provider, customer_ref: customerId, creating_since: null }).eq("store_id", shop.id).is("provider_id", null);
        if (error) throw error;
      }
      const payments = await asaas<{ data: Charge[] }>(`/subscriptions/${provider}/payments?limit=20`);
      const invoice = payments.data.find(p => p.status === "PENDING" || p.status === "OVERDUE")?.invoiceUrl;
      return respond(200, invoice ? "Cobrança sandbox disponível." : "Assinatura localizada. Confira a confirmação no painel.", invoice);
    } catch { return respond(503, "O checkout de teste está indisponível ou em conciliação."); }
  } } },
});
