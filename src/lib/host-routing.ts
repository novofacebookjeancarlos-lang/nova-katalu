// Canonical host model adapted from Katálu. Preview hosts retain path URLs.
export const publicStoreDomain = "kataluu.com.br";

const demoHosts = new Map([
  ["demo-suplementos", "~fitness"],
  ["demo-moda", "~colecoes"],
  ["demo-tenis", "~sneakers"],
  ["demo-beleza", "~rituais"],
  ["demo-geral", "~geral"],
]);

export const reservedHosts = new Set(["www","app","admin","api","painel","auth","static","cdn","control","demo","assets","mail","email","checkout","support","login","dashboard","suporte","register","cadastro","onboarding","plans","plano","planos","pagamento","pagamentos","webhook","webhooks","katalu","root","help","sobre","contato","public","status","catalogo","formulario","pagina-loja","send","rsend",...demoHosts.keys()]);
export function normalizeStoreSlug(name: string) {
  return name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32).replace(/-+$/g, "");
}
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
  const demoSlug = demoHosts.get(sub);
  if (demoSlug) return { kind: "store", slug: demoSlug } as const;
  if (validStoreSlug(sub)) return { kind: "store", slug: sub } as const;
  return { kind: "invalid" } as const;
}
export function storeAddress(slug: string, base: string) {
  if (base && validStoreSlug(slug)) return "https://" + slug + "." + base + "/";
  return "/loja/" + encodeURIComponent(slug);
}
