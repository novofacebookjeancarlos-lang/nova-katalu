import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { getPublicCatalogOnServer } from "./catalog.server";

/**
 * Evita que o loader isomórfico consulte o Supabase diretamente no navegador.
 * A resposta HTTP da server function continua privada/não cacheável por CDN;
 * apenas o JSON público validado é armazenado na Cache API interna do Worker.
 */
export const getPublicCatalog = createServerFn({ method: "GET" })
  .inputValidator((data: { slug: string }) => data)
  .handler(async ({ data }) => {
    const result = await getPublicCatalogOnServer(data.slug);
    setResponseHeader("x-katalu-cache", result.cacheStatus);
    return result.catalog;
  });
