/**
 * Cache público do catálogo. Nunca armazene respostas autenticadas neste módulo.
 * Cache API do Cloudflare é regional ao datacenter (não é cache global).
 */
export type CatalogCacheStatus = "HIT" | "MISS" | "BYPASS";
export type CatalogCache = Pick<Cache, "match" | "put">;

const CACHE_NAMESPACE = "https://catalog.cache.internal/v1/";
const PUBLIC_TTL_SECONDS = 60;
const NEGATIVE_TTL_SECONDS = 30;

export async function readCachedPublicCatalog<T>(
  slug: string,
  fetchCatalog: () => Promise<T | null>,
  options: { enabled: boolean; cache?: CatalogCache },
): Promise<{ catalog: T | null; cacheStatus: CatalogCacheStatus }> {
  const cache = options.cache;
  if (!options.enabled || !cache) {
    return { catalog: await fetchCatalog(), cacheStatus: "BYPASS" };
  }

  // A chave depende do slug validado pela camada de servidor, nunca do Host.
  const key = new Request(CACHE_NAMESPACE + encodeURIComponent(slug));
  try {
    const hit = await cache.match(key);
    if (hit?.ok) {
      const body = (await hit.json()) as { catalog: T | null };
      if (body && Object.prototype.hasOwnProperty.call(body, "catalog")) {
        return { catalog: body.catalog, cacheStatus: "HIT" };
      }
    }
  } catch {
    // Falha de infraestrutura de cache não pode derrubar a vitrine.
  }

  const catalog = await fetchCatalog();
  const ttl = catalog === null ? NEGATIVE_TTL_SECONDS : PUBLIC_TTL_SECONDS;
  try {
    await cache.put(key, new Response(JSON.stringify({ catalog }), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": `public, max-age=${ttl}`,
      },
    }));
  } catch {
    // A resposta correta continua disponível mesmo com Cache API indisponível.
  }
  return { catalog, cacheStatus: "MISS" };
}
