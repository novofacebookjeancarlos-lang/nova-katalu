import { pricingConfig, expandedPhotoCents } from "./pricing.config.ts";

export type PlanType = "catalogo" | "loja";
type Tier = { readonly limit: number; readonly cents: number };
type PlanConfig = { readonly base: number; readonly ceiling: number; readonly products: readonly Tier[]; readonly photos: readonly Tier[] };

export type PlanSelection = {
  tipo: PlanType;
  /** A tier is identified by its inclusive contracted maximum, not current usage. */
  faixaProdutos: number;
  faixaFotos: number;
  videoHospedagem?: number;
  videoViews?: number;
};

export type PlanQuote = {
  base: number; adicionalProdutos: number; adicionalFotos: number;
  ajusteArredondamento: number; subtotalPlano: number;
  videoHospedagem: number; videoViews: number; subtotalVideo: number;
  total: number;
  limites: { maxProdutos: number; maxFotosPorProduto: number; maxVideos: number; maxViewsMes: number };
  priceTableVersion: string;
};

const selectionKeys = new Set(["tipo", "faixaProdutos", "faixaFotos", "videoHospedagem", "videoViews"]);

function findTier(tiers: readonly Tier[], value: unknown, label: string): Tier {
  const tier = tiers.find(item => item.limit === value);
  if (!tier) throw new Error(`Faixa de ${label} inválida.`);
  return tier;
}

/** Round the base plan upward to the next ,90, without exceeding its published ceiling. */
export function roundPlanCents(raw: number, ceiling: number): number {
  const ending = pricingConfig.endingCents;
  return Math.min(ceiling, Math.ceil((raw - ending) / 100) * 100 + ending);
}

function videoQuote(host: unknown, views: unknown): { hosting: Tier; views: Tier } {
  if (host === undefined && views === undefined) {
    return { hosting: { limit: 0, cents: 0 }, views: { limit: 0, cents: 0 } };
  }
  return {
    hosting: findTier(pricingConfig.video.hosting, host, "hospedagem de vídeos"),
    views: findTier(pricingConfig.video.views, views, "visualizações"),
  };
}

/** Shared pure quote. The backend must run this independently on untrusted selections. */
export function calculatePlan(input: unknown): PlanQuote {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("Seleção de plano inválida.");
  const value = input as Record<string, unknown>;
  if (Object.keys(value).some(key => !selectionKeys.has(key))) throw new Error("Campo de plano inválido.");
  if (value.tipo !== "catalogo" && value.tipo !== "loja") throw new Error("Tipo de plano inválido.");
  const plan: PlanConfig = pricingConfig[value.tipo];
  const products = findTier(plan.products, value.faixaProdutos, "produtos");
  const photos = findTier(plan.photos, value.faixaFotos, "fotos");
  const video = videoQuote(value.videoHospedagem, value.videoViews);
  const photoCents=expandedPhotoCents(products.limit,photos);
  const raw = plan.base + products.cents + photoCents;
  const subtotalPlano = roundPlanCents(raw, plan.ceiling);
  const subtotalVideo = video.hosting.cents + video.views.cents;
  return {
    base: plan.base, adicionalProdutos: products.cents, adicionalFotos: photoCents,
    ajusteArredondamento: subtotalPlano - raw, subtotalPlano,
    videoHospedagem: video.hosting.cents, videoViews: video.views.cents, subtotalVideo,
    total: subtotalPlano + subtotalVideo,
    limites: {
      maxProdutos: products.limit, maxFotosPorProduto: photos.limit,
      maxVideos: video.hosting.limit, maxViewsMes: video.views.limit,
    },
    priceTableVersion: pricingConfig.version,
  };
}
