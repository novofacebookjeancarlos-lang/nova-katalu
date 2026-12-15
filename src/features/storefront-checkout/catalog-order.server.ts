import { observeOperation } from "../control/operation-outcomes.server";
import {checkCommercialOperation} from "../commerce/operational-authority.server.ts";
import { z } from "zod";
import { adminDb } from "../../lib/asaas.server";
import { readBoundedJson, RequestBodyTooLarge } from "../../lib/bounded-json.server";
import { basketSchema } from "./contracts";
import { PublicRateLimitExceeded, requirePublicRateLimit } from "./rate.server";

const form = z.object({
  slug: z.string().regex(/^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$/),
  requestKey: z.uuid(),
  name: z.string().trim().min(2).max(120),
  phone: z.string().regex(/^\d{10,15}$/),
  basket: basketSchema,
  checkout: z.object({
    payment: z.enum(["pix", "card", "cash"]),
    fulfillment: z.enum(["pickup", "delivery"]),
    needs_change: z.boolean(),
    tender_cents: z.number().int().min(0).max(9999999999).nullable(),
    address: z.record(z.string(), z.string().max(500)),
  }).strict(),
}).strict();

const reply = (status: number, message: string) =>
  Response.json({ message }, { status, headers: { "Cache-Control": "no-store" } });


/** Handle WhatsApp catalogue orders without putting economic rules in the route. */
export async function handleCatalogOrder(request:Request):Promise<Response> {
    return observeOperation("catalog_order", async()=>{
    let json: unknown;
    try { json = await readBoundedJson(request); }
    catch (error) { return reply(error instanceof RequestBodyTooLarge ? 413 : 400, "Dados do pedido inválidos."); }
    const input = form.safeParse(json);
    if (!input.success) return reply(400, "Confira os dados do pedido.");
    const data = input.data;
    try {
      const db = adminDb();
      await requirePublicRateLimit(db, request, data.slug, "catalog");
      const { data: store, error: shopError } = await db.from("stores")
        .select("id").eq("slug", data.slug).or("sales_mode.eq.catalog,and(sales_mode.eq.storefront,checkout_delivery_mode.eq.whatsapp)").maybeSingle();
      if (shopError) return reply(503, "Não foi possível consultar a loja.");
      if (!store) return reply(404, "Catálogo indisponível.");
      const denied=await checkCommercialOperation(db,store.id,"catalog.order");
      if(denied)return denied;
      const { data: orderId, error } = await db.rpc("submit_catalog_order_v2", {
        shop: store.id, request_key: data.requestKey, customer_name: data.name,
        customer_phone: data.phone, basket: data.basket, checkout: data.checkout,
      });
      if (error || typeof orderId !== "string") return reply(409, "Não foi possível registrar o pedido. Confira os itens, o estoque e a entrega.");
      return Response.json({ orderId }, { headers: { "Cache-Control": "no-store" } });
    } catch (error) {
      if (error instanceof PublicRateLimitExceeded) return reply(429, error.message);
      return reply(503, "Não foi possível registrar o pedido. Tente novamente.");
    }
    });
}
