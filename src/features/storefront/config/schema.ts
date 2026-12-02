import { z } from "zod";

const optionalBoolean = z.boolean().optional().catch(undefined);
const optionalText = (max: number) => z.string().max(max).optional().catch(undefined);

export const storefrontSettings = z.object({
  purchaseMode: z.enum(["whatsapp", "both", "bag", "browse"]).optional().catch(undefined),
  showPrice: optionalBoolean,
  showSearch: optionalBoolean,
  showCategories: optionalBoolean,
  showSoldOut: optionalBoolean,
  showPromotion: optionalBoolean,
  addLabel: optionalText(40),
  announcement: optionalText(100),
  pixPercent: z.number().min(0).max(50).optional().catch(undefined),
  installments: z.number().int().min(1).max(24).optional().catch(undefined),
}).optional().catch(undefined);

export const layoutOptions = z.object({
  columns: z.number().int().min(2).max(6).optional().catch(undefined),
  showRelated: optionalBoolean,
  sections: z.array(z.enum(["banner", "categories", "products"])).max(3)
    .transform(values => [...new Set(values)]).optional().catch(undefined),
}).optional().catch(undefined);
