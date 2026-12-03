import { calculatePlan, type PlanSelection } from "./calculate-plan.ts";
import { decodeSelection } from "./selection.ts";
import { pricingConfig } from "./pricing.config.ts";

export type BaseTerms = {
  kind: "plan";
  price_table_version: string;
  sales_mode: "catalog" | "storefront";
  max_products: number;
  max_photos_per_product: number;
  base_cents: number;
  product_cents: number;
  photo_cents: number;
  rounding_cents: number;
  monthly_cents: number;
};
export type VideoTerms = {
  kind: "video";
  price_table_version: string;
  max_videos: number;
  max_views_per_cycle: number;
  video_hosting_cents: number;
  video_views_cents: number;
  monthly_cents: number;
};

/** Produces proposed terms only; does not reserve, activate or bill a contract. */
export function preparePersonalizedQuote(selection: PlanSelection) {
  const quote = calculatePlan(selection);
  const plan: BaseTerms = {
    kind: "plan", price_table_version: quote.priceTableVersion,
    sales_mode: selection.tipo === "loja" ? "storefront" : "catalog",
    max_products: quote.limites.maxProdutos, max_photos_per_product: quote.limites.maxFotosPorProduto,
    base_cents: quote.base, product_cents: quote.adicionalProdutos,
    photo_cents: quote.adicionalFotos, rounding_cents: quote.ajusteArredondamento,
    monthly_cents: quote.subtotalPlano,
  };
  const video: VideoTerms | null = quote.subtotalVideo === 0 ? null : {
    kind: "video", price_table_version: quote.priceTableVersion,
    max_videos: quote.limites.maxVideos, max_views_per_cycle: quote.limites.maxViewsMes,
    video_hosting_cents: quote.videoHospedagem, video_views_cents: quote.videoViews,
    monthly_cents: quote.subtotalVideo,
  };
  return { quote, plan, video };
}

const reply = (status: number, data: object) => Response.json(data, {
  status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
});

/** Public, read-only calculation of an offer. Never accepts cents, tenant or provider data. */
export function personalizedQuoteResponse(request: Request, enabled: boolean) {
  if (!enabled) return reply(404, { message: "Simulação indisponível neste ambiente." });
  if (request.method !== "GET") return reply(405, { message: "Método inválido." });
  const params = new URL(request.url).searchParams;
  if ([...params.keys()].some(key => key !== "personalizedQuote" && key !== "priceVersion")
      || params.getAll("personalizedQuote").length !== 1 || params.getAll("priceVersion").length !== 1)
    return reply(400, { message: "Seleção inválida." });
  if (params.get("priceVersion") !== pricingConfig.version)
    return reply(409, { message: "Tabela de preços atualizada. Recarregue a simulação." });
  const selection = decodeSelection(params.get("personalizedQuote"));
  if (!selection) return reply(400, { message: "Seleção inválida." });
  return reply(200, { ...preparePersonalizedQuote(selection), previewOnly: true });
}
