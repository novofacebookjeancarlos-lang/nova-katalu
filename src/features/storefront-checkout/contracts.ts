import { z } from "zod";

const variant = z.object({
  variant_id: z.string().uuid(),
  quantity: z.number().int().min(1).max(999),
}).strict();

export const basketSchema = z.array(variant).min(1).max(50).superRefine((items, ctx) => {
  const found = new Set<string>();
  for (const [index,item] of items.entries()) {
    if (found.has(item.variant_id))
      ctx.addIssue({ code: "custom", path: [index,"variant_id"], message: "Variação duplicada" });
    found.add(item.variant_id);
  }
});
export type BasketLine = z.infer<typeof variant>;

export const quoteRequestSchema = z.object({
  slug: z.string().regex(/^[a-z0-9](?:[a-z0-9-]{1,62}[a-z0-9])$/),
  requestKey: z.string().uuid(),
  destinationCep: z.string().regex(/^\d{8}$/),
  basket: basketSchema,
}).strict();

export const checkoutRequestSchema = z.object({
  slug: z.string().regex(/^[a-z0-9](?:[a-z0-9-]{1,62}[a-z0-9])$/),
  requestKey: z.string().uuid(),
  quoteId: z.string().uuid(),
  buyerName: z.string().trim().min(2).max(120),
  buyerEmail: z.email().max(254),
  basket: basketSchema,
}).strict();

export function canonicalBasket(items: BasketLine[]) {
  return [...items].sort((a,b) => a.variant_id.localeCompare(b.variant_id));
}

/** Provider prices must be exact 2-decimal BRL, never float input from buyer. */
export function brlToCents(value: unknown): number {
  const raw = typeof value === "number" && Number.isFinite(value) ? value.toFixed(2) : value;
  if (typeof raw !== "string" || !/^\d{1,8}(?:\.\d{1,2})?$/.test(raw))
    throw new Error("Preço do provedor inválido.");
  const [unit, fractional=""] = raw.split(".");
  const cents = Number(unit)*100+Number(fractional.padEnd(2,"0"));
  if (!Number.isSafeInteger(cents) || cents<0) throw new Error("Preço do provedor inválido.");
  return cents;
}

/** The browser may only follow a checkout URL hosted by Mercado Pago. */
export function validMercadoPagoCheckoutUrl(candidate: unknown): string {
  if (typeof candidate !== "string" || candidate.length>2500) throw new Error("Link de checkout inválido.");
  const url = new URL(candidate);
  if (url.protocol!=="https:" || url.username || url.password || url.port ||
      !["www.mercadopago.com.br","sandbox.mercadopago.com.br","mercadopago.com.br"].includes(url.hostname))
    throw new Error("Link de checkout inválido.");
  return url.toString();
}
