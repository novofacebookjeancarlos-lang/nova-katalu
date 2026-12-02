import type { Catalog } from "../../lib/catalog";
import { validStoreSlug } from "../../lib/host-routing";
import { publicDb } from "../../lib/supabase";
import { readCachedPublicCatalog } from "./catalog-cache";

/**
 * Todas as leituras públicas passam pelo servidor, inclusive navegação SPA.
 * CATALOG_CACHE=off por padrão: sem dependência operacional da Cache API.
 */
export async function getPublicCatalogOnServer(slug: string) {
  // Evita consultar Postgres por slugs inválidos/reservados.
  if (!validStoreSlug(slug)) {
    return { catalog: null as Catalog | null, cacheStatus: "BYPASS" as const };
  }

  const runtimeCache = typeof caches === "undefined"
    ? undefined
    : (caches as CacheStorage & { default?: Cache }).default;
  return readCachedPublicCatalog<Catalog>(slug, async () => {
    const db = publicDb();
    if (!db) return null;
    const { data, error } = await db.rpc("public_catalog", { shop_slug: slug });
    if (error) throw new Error("Não foi possível carregar a loja.");
    return (data ?? null) as Catalog | null;
  }, {
    enabled: process.env.CATALOG_CACHE === "on",
    cache: runtimeCache,
  });
}
