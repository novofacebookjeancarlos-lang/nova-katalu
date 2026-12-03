import { calculatePlan, type PlanSelection, type PlanType } from "./calculate-plan.ts";
import { pricingConfig } from "./pricing.config.ts";

export const defaultSelection: PlanSelection = { tipo: "catalogo", faixaProdutos: 50, faixaFotos: 5 };
export const previewStorageKey = "katalu.plan-preview.v1";

/** Transport only tier identifiers; the preview never authorizes a purchase. */
export function encodeSelection(selection: PlanSelection): string {
  calculatePlan(selection);
  return [selection.tipo, selection.faixaProdutos, selection.faixaFotos,
    selection.videoHospedagem ?? 0, selection.videoViews ?? 0].join(".");
}

export function decodeSelection(raw: unknown): PlanSelection | undefined {
  if (typeof raw !== "string" || raw.length > 80) return;
  const [tipo, products, photos, host, views, ...extra] = raw.split(".");
  if (extra.length || ![products, photos, host, views].every(part => /^\d{1,5}$/.test(part ?? ""))) return;
  if (tipo !== "catalogo" && tipo !== "loja") return;
  const selection: PlanSelection = {
    tipo, faixaProdutos: Number(products), faixaFotos: Number(photos),
    ...(host === "0" && views === "0" ? {} : { videoHospedagem: Number(host), videoViews: Number(views) }),
  };
  try { calculatePlan(selection); return selection; } catch { return; }
}

export function previewHref(path: string, selection: PlanSelection): string {
  const separator = path.includes("?") ? "&" : "?";
  return path + separator + "plano=" + (selection.tipo==="loja"?"storefront":"catalog") + "&simulacao=" + encodeURIComponent(encodeSelection(selection));
}

export function nextSelection(current: PlanSelection, kind: "products" | "photos"): PlanSelection | undefined {
  calculatePlan(current);
  const tiers = pricingConfig[current.tipo][kind];
  const field = kind === "products" ? "faixaProdutos" : "faixaFotos";
  const next = tiers.find(tier => tier.limit > current[field]);
  return next ? { ...current, [field]: next.limit } : undefined;
}

export function selectionForMode(tipo: PlanType): PlanSelection {
  return { ...defaultSelection, tipo };
}

export function restorePreview(raw: string | null, now: number): PlanSelection | undefined {
  if (!raw || raw.length > 300) return;
  try {
    const data = JSON.parse(raw);
    if (data.version !== pricingConfig.version || !Number.isFinite(data.expires) || data.expires <= now) return;
    return decodeSelection(data.selection);
  } catch { return; }
}

export function storePreview(selection: PlanSelection, now: number): string {
  return JSON.stringify({ version: pricingConfig.version, selection: encodeSelection(selection),
    expires: now + 7 * 24 * 60 * 60 * 1000 });
}
