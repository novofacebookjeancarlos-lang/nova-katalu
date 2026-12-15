import { z } from "zod";
import { cardDataSchema } from "./card-contract.ts";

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
  destinationCep: z.string().regex(/^(?:\d{8})?$/).optional(),
  coupon: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,32}$/).optional(),
  buyerEmail: z.email().max(254).optional(),
  basket: basketSchema,
}).strict();

export const deliveryAddressSchema = z.object({
  postalCode:z.string().regex(/^\d{8}$/),
  street:z.string().trim().min(3).max(160),
  number:z.string().trim().min(1).max(20),
  district:z.string().trim().min(2).max(100),
  city:z.string().trim().min(2).max(100),
  state:z.string().regex(/^[A-Z]{2}$/),
  complement:z.string().trim().max(120).optional(),
}).strict();

export const checkoutRequestSchema = z.object({
  slug: z.string().regex(/^[a-z0-9](?:[a-z0-9-]{1,62}[a-z0-9])$/),
  requestKey: z.string().uuid(),
  quoteId: z.string().uuid(),
  buyerName: z.string().trim().min(2).max(120),
  buyerEmail: z.email().max(254),
  buyerPhone: z.string().regex(/^\d{10,13}$/),
  deliveryAddress: deliveryAddressSchema.optional(),
  card: cardDataSchema.optional(),
  pixDocument: z.discriminatedUnion("type", [
    z.object({type:z.literal("CPF"),number:z.string().regex(/^\d{11}$/)}).strict(),
    z.object({type:z.literal("CNPJ"),number:z.string().regex(/^\d{14}$/)}).strict(),
  ]).optional(),
  coupon: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,32}$/).optional(),
  basket: basketSchema,
}).strict().refine(v=>!(v.card&&v.pixDocument));

export function canonicalBasket(items: BasketLine[]) {
  return [...items].sort((a,b) => a.variant_id.localeCompare(b.variant_id));
}

/** Compare provider-stored baskets only after validating canonical item identity and quantity. */
export function sameCanonicalBasket(actual: unknown, expected: unknown): boolean {
  const parsed = basketSchema.safeParse(actual);
  return parsed.success && JSON.stringify(canonicalBasket(parsed.data)) === JSON.stringify(expected);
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
      !["www.mercadopago.com.br","sandbox.mercadopago.com.br","mercadopago.com.br","www.mercadopago.com","sandbox.mercadopago.com","mercadopago.com"].includes(url.hostname))
    throw new Error("Link de checkout inválido.");
  return url.toString();
}
