import type { Theme } from "../../lib/catalog";

/** Only show 'published' after the owner can read the exact selected layout,
 * device-specific banners and shared brand fields from the published row.
 * The database deliberately normalizes options; compare the *persisted draft*
 * returned by the save RPC, never the unsanitized browser input. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return "{" + Object.keys(record).sort().map(key =>
      JSON.stringify(key) + ":" + canonical(record[key]),
    ).join(",") + "}";
  }
  return JSON.stringify(value) ?? "null";
}

export function isPublishedThemeVerified(
  published: Partial<Theme> | null | undefined,
  persistedDraft: Partial<Theme> | null | undefined,
): boolean {
  if (!published || !persistedDraft ||
      !published.layoutId || !persistedDraft.layoutId ||
      published.layoutId !== persistedDraft.layoutId) return false;
  const fields = ["name", "logo", "banner", "banners", "settingsByLayout", "settings", ...(persistedDraft.layoutId==="classico"?["font","palette","accent","radius","buttonStyle"] as const:[])] as const;
  return fields.every(field => canonical(published[field]) === canonical(persistedDraft[field]));
}

/** Catch normalization that silently dropped a just-edited layout or banner,
 * before a misleading successful-save notification is shown. */
export function isEditedThemePersisted(
  requested: Theme,
  persisted: Partial<Theme> | null | undefined,
): boolean {
  if (!persisted || persisted.layoutId !== requested.layoutId) return false;
  for (const field of ["name", "logo", "banner", "banners", ...(requested.layoutId==="classico"?["font","palette","accent","radius","buttonStyle"] as const:[])] as const) {
    if (requested.layoutId==="classico" && requested[field]===undefined && (field==="font"||field==="palette"||field==="accent"||field==="radius"||field==="buttonStyle")) continue;
    if (canonical(requested[field]) !== canonical(persisted[field])) return false;
  }
  const expectedOptions = requested.settingsByLayout?.[requested.layoutId];
  const actualOptions = persisted.settingsByLayout?.[requested.layoutId];
  if (expectedOptions) {
    for (const key of Object.keys(expectedOptions) as (keyof typeof expectedOptions)[]) {
      if (canonical(expectedOptions[key]) !== canonical(actualOptions?.[key])) return false;
    }
  }
  return true;
}
