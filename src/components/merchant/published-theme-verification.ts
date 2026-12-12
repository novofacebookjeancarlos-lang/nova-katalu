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
  const fields = ["name", "logo", "banner", "banners", "settingsByLayout", "settings"] as const;
  return fields.every(field => canonical(published[field]) === canonical(persistedDraft[field]));
}
