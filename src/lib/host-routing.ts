// Canonical host model adapted from Katálu. Preview hosts retain path URLs.
export const publicStoreDomain = "kataluu.com.br";

const demoHosts = new Map([
  ["demo-vitrine2", "~vitrine2"],
  ["demo-moda", "~colecoes"],
  ["demo-classico", "~classico"],
]);
// Retired platform-owned hostnames remain reserved against tenant takeover, not routed as demos.
const retiredDemoHosts = ["demo-suplementos","demo-tenis","demo-beleza","demo-geral"];

export const reservedHosts = new Set(["www","app","admin","api","painel","auth","static","cdn","img","control","demo","assets","mail","email","checkout","support","login","dashboard","suporte","revenda","register","cadastro","onboarding","plans","plano","planos","pagamento","pagamentos","webhook","webhooks","katalu","root","help","sobre","contato","public","status","catalogo","formulario","pagina-loja","send","rsend",...demoHosts.keys(),...retiredDemoHosts]);
export function normalizeStoreSlug(name: string) {
  return name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32).replace(/-+$/g, "");
}
/** The former billing placeholder is not a chosen public address. */
export function provisionalStoreSlug(slug:string,owner:string){return slug==="loja-"+owner.replace(/-/g,"").slice(0,18);}
export function validChosenStoreSlug(slug:string){return slug.length>=3&&slug.length<=32&&validStoreSlug(slug)&&!/^loja-[0-9a-f]{18}$/.test(slug);}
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
  if (sub === "app" || sub === "control" || sub === "checkout" || sub === "revenda") return { kind: sub } as const;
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
const appAreas = new Set(["acesso","conta","checkout","onboarding","confirmar-email","recuperar-senha"]);
const legalAreas = new Set(["termos","privacidade"]);

/** Strip auth secrets and unrelated parameters without losing the canonical auth route. */
export function cleanAuthLinkPath(url: URL): string {
  const area = url.searchParams.get("area");
  if (url.pathname === "/" && (area === "confirmar-email" || area === "recuperar-senha")) {
    return "/?area=" + area;
  }
  return url.pathname;
}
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

export type StorefrontHost = { host: string; slug: string };

export function categoryFromSearch(value: unknown) {
  return typeof value === "string" && value.startsWith("c:") ? value.slice(2) : "";
}

function storefrontContext(url: URL, base: string, custom?: StorefrontHost) {
  if (custom?.host === url.hostname) return custom;
  const host = resolveHost(url.hostname, base);
  if (host.kind === "store") return { host: url.hostname, slug: host.slug };
}

const productPage = /^\/produto\/[A-Za-z0-9_-]+$/;
const categoryPage = /^\/categoria\/([^/]+)$/;

export function storefrontPageUrl(url: URL, slug: string): URL | undefined {
  const result = new URL(url.href);
  const path = result.pathname.replace(/\/$/, "") || "/";
  if (path === "/" || productPage.test(path)) {
    result.pathname = "/loja/" + slug + (path === "/" ? "" : path);
    return result;
  }
  const category = path.match(categoryPage);
  if (category) {
    try {
      const name = /^~\.{1,2}$/.test(category[1]) ? category[1].slice(1) : decodeURIComponent(category[1]);
      result.searchParams.set("categoria", "c:" + name);
    } catch { return; }
    result.pathname = "/loja/" + slug;
    return result;
  }
}

function cleanStorefrontUrl(url: URL, suffix: string): URL {
  const result = new URL(url.href);
  const category = categoryFromSearch(result.searchParams.get("categoria"));
  const segment = /^\.{1,2}$/.test(category) ? "~" + category : encodeURIComponent(category).replace(/^~/, "%7E");
  result.pathname = suffix || (segment ? "/categoria/" + segment : "/");
  if (!suffix) result.searchParams.delete("categoria");
  return result;
}

/** Keep legacy page addresses working while separating public and private hosts. */
export function canonicalPageUrl(url: URL, base: string, cutover = false, custom?: StorefrontHost): URL | undefined {
  const host = resolveHost(url.hostname, base);
  const storefront = storefrontContext(url, base, custom);
  if (!storefront && (host.kind === "preview" || host.kind === "invalid")) return;
  const path = url.pathname.replace(/\/$/, "") || "/";
  const area = path.slice(1);
  let result: URL | undefined;
  if (path === "/revenda" && !storefront) {
    result = atHost(url, "revenda", base);
  } else if (host.kind === "checkout" && path === "/checkout") {
    result = atHost(url, "checkout", base);
  } else if (path === "/control" || (path === "/acesso" && (url.searchParams.get("admin") === "true" || host.kind === "control"))) {
    result = atHost(url, "control", base);
    result.searchParams.delete("admin");
    result.searchParams.delete("area");
    result.searchParams.delete("modo");
  } else if (path === "/painel" || appAreas.has(area)) {
    if (host.kind === "marketing" && !cutover) return;
    result = atHost(url, "app", base);
    result.searchParams.delete("area");
    if (path !== "/painel") result.searchParams.set("area",area);
  } else if (host.kind === "marketing" && path === "/" && legalAreas.has(url.searchParams.get("pagina") ?? "")) {
    result = new URL(url.href);
    result.pathname = "/" + result.searchParams.get("pagina");
    result.searchParams.delete("pagina");
  } else {
    const storeMatch = path.match(/^\/(?:loja|l)\/([^/]+)(\/produto\/[A-Za-z0-9_-]+)?$/);
    if (storeMatch) {
      let slug: string;
      try { slug = decodeURIComponent(storeMatch[1]); } catch { return; }
      if (storefront?.slug === slug) {
        result = cleanStorefrontUrl(url, storeMatch[2] ?? "");
      } else if (!custom && (host.kind === "store" || cutover)) {
        const sub = storefrontHost(slug);
        if (sub) result = cleanStorefrontUrl(atHost(url, sub, base), storeMatch[2] ?? "");
      }
    }
  }
  if (result && result.href !== url.href) return result;
}

/** Map root addresses back onto the existing TanStack routes. No business logic is moved. */
export function internalPageUrl(url: URL, base: string, custom?: StorefrontHost): URL | undefined {
  const storefront = storefrontContext(url, base, custom);
  if (storefront) return storefrontPageUrl(url, storefront.slug);
  const host = resolveHost(url.hostname,base);
  const result = new URL(url.href);
  if (url.pathname !== "/") return;
  if (host.kind === "app") {
    const area = url.searchParams.get("area") || "";
    result.pathname = appAreas.has(area) ? "/" + area : "/painel";
    result.searchParams.delete("area");
    result.searchParams.delete("admin");
    return result;
  }
  if (host.kind === "control") {
    result.pathname = "/control";
    result.searchParams.delete("area");
    result.searchParams.delete("admin");
    result.searchParams.delete("modo");
    return result;
  }
  if (host.kind === "revenda") {
    result.pathname = "/revenda";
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
