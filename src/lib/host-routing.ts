// Canonical host model adapted from Katálu. Preview hosts retain path URLs.
export const reservedHosts = new Set(["www","app","admin","api","painel","auth","static","cdn","control","demo","assets","mail","email","checkout","support"]);
export function validStoreSlug(slug: string) {
  return /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(slug) && !reservedHosts.has(slug);
}
export function resolveHost(hostname: string, base: string) {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  const domain = base.toLowerCase().trim();
  if (!domain) return { kind: "preview" } as const;
  if (host === domain || host === "www." + domain) return { kind: "marketing" } as const;
  if (!host.endsWith("." + domain)) return { kind: "preview" } as const;
  const sub = host.slice(0, -domain.length - 1);
  if (sub === "app" || sub === "control" || sub === "checkout") return { kind: sub } as const;
  if (validStoreSlug(sub)) return { kind: "store", slug: sub } as const;
  return { kind: "invalid" } as const;
}
export function storeAddress(slug: string, base: string) {
  if (base && validStoreSlug(slug)) return "https://" + slug + "." + base + "/";
  return "/loja/" + encodeURIComponent(slug);
}
