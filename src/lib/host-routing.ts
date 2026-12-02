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


/** Browser URL is separate from the internal route tree. Auth stays on the app or Control origin. */
const appAreas = new Set(["acesso","conta","checkout","onboarding"]);
const legalAreas = new Set(["termos","privacidade"]);
function atHost(url: URL, host: string, base: string) {
  const result = new URL(url.href);
  result.protocol = "https:";
  result.hostname = host ? host + "." + base : base;
  result.port = "";
  result.pathname = "/";
  return result;
}
function storefrontHost(slug: string) {
  return validStoreSlug(slug) ? slug : [...demoHosts.entries()].find(([,value]) => value === slug)?.[0];
}

/** Resolve the canonical public URL, without touching assets, API routes, or preview hosts.
 * The marketing cutover is opt-in until DNS and auth callback URLs have been verified.
 */
export function canonicalPageUrl(url: URL, base: string, cutover = false): URL | undefined {
  const host = resolveHost(url.hostname, base);
  if (host.kind === "preview" || host.kind === "invalid") return;
  const path = url.pathname.replace(/\/$/, "") || "/";
  const area = path.slice(1);
  let result: URL | undefined;
  if (host.kind === "checkout" && path === "/") {
    result = atHost(url, "app", base);
    result.searchParams.set("area","checkout");
  } else if (path === "/control" || (path === "/acesso" && (url.searchParams.get("admin") === "true" || host.kind === "control"))) {
    if (host.kind === "marketing" && !cutover) return;
    result = atHost(url, "control", base);
    result.searchParams.delete("admin");
    result.searchParams.delete("area");
    if (path === "/acesso") result.searchParams.set("area","acesso");
  } else if (path === "/painel" || appAreas.has(area)) {
    if (host.kind === "marketing" && !cutover) return;
    result = atHost(url, "app", base);
    result.searchParams.delete("area");
    if (path !== "/painel") result.searchParams.set("area",area);
  } else if (legalAreas.has(area)) {
    if (!cutover) return;
    result = atHost(url, "", base);
    result.searchParams.set("pagina",area);
  } else {
    const storeMatch = path.match(/^\/(?:loja|l)\/([^/]+)(\/produto\/[^/]+)?$/);
    if (storeMatch) {
      let slug: string;
      try { slug = decodeURIComponent(storeMatch[1]); } catch { return; }
      const sub = storefrontHost(slug);
      if (!sub || (host.kind !== "store" && !cutover)) return;
      result = atHost(url,sub,base);
      result.pathname = storeMatch[2] || "/";
    }
  }
  if (result && result.href !== url.href) return result;
}

/** Map root addresses back onto the existing TanStack routes. No business logic is moved. */
export function internalPageUrl(url: URL, base: string): URL | undefined {
  const host = resolveHost(url.hostname,base);
  const result = new URL(url.href);
  if (host.kind === "store") {
    if (url.pathname === "/" || url.pathname.startsWith("/produto/")) {
      result.pathname = "/loja/" + host.slug + (url.pathname === "/" ? "" : url.pathname);
      return result;
    }
  }
  if (url.pathname !== "/") return;
  if (host.kind === "app") {
    const area = url.searchParams.get("area") || "";
    result.pathname = appAreas.has(area) ? "/" + area : "/painel";
    result.searchParams.delete("area");
    result.searchParams.delete("admin");
    return result;
  }
  if (host.kind === "control") {
    const access = url.searchParams.get("area") === "acesso";
    result.pathname = access ? "/acesso" : "/control";
    result.searchParams.delete("area");
    if (access) result.searchParams.set("admin","true");
    return result;
  }
  if (host.kind === "checkout") {
    result.pathname = "/checkout";
    return result;
  }
  if (host.kind === "marketing") {
    const area = url.searchParams.get("pagina") || "";
    if (legalAreas.has(area)) {
      result.pathname = "/" + area;
      result.searchParams.delete("pagina");
      return result;
    }
  }
}
