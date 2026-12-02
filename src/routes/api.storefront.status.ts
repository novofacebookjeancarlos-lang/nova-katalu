import { createFileRoute } from "@tanstack/react-router";
import { adminDb } from "../lib/asaas.server";
import { mpMode, storefrontFeatureEnabled } from "../features/storefront-checkout/mercadopago.server";
import { saoPauloDate } from "../features/platform-subscription/access-status";
import { providerEnvironment } from "../features/commerce/oauth-providers.server";
import { readCachedPublicCatalog } from "../features/storefront/catalog-cache";

export const Route=createFileRoute("/api/storefront/status")({
  server:{handlers:{GET:async({request})=>{
    const headers={"Cache-Control":"no-store"};
    const off=()=>Response.json({enabled:false},{headers});
    if(!storefrontFeatureEnabled()) return off();
    const slug=new URL(request.url).searchParams.get("slug") ?? "";
    if(!/^[a-z0-9](?:[a-z0-9-]{1,62}[a-z0-9])$/.test(slug)) return off();
    const load = async () => {
      const db=adminDb();
      const {data:store,error}=await db.from("stores")
        .select("id,published,sales_mode,suspended_at").eq("slug",slug).maybeSingle();
      if(error || !store || !store.published || store.suspended_at ||
          store.sales_mode!=="storefront") return { enabled: false };
      const [sub,environment,runtime,connections]=await Promise.all([
        db.from("subscriptions").select("status,paid_until,provider_environment")
          .eq("store_id",store.id).maybeSingle(),
        db.from("platform_billing_environment").select("environment").eq("singleton",true).single(),
        db.from("storefront_checkout_runtime").select("enabled,environment").eq("singleton",true).single(),
        db.from("commerce_connections").select("provider,environment").eq("store_id",store.id),
      ]);
      if(sub.error || environment.error || runtime.error || connections.error ||
         !runtime.data?.enabled || runtime.data.environment!==mpMode() ||
         sub.data?.status!=="active" || !sub.data.paid_until ||
         sub.data.paid_until<saoPauloDate() ||
         sub.data.provider_environment!==environment.data?.environment) return { enabled: false };
      const providers=new Set((connections.data??[])
        .filter(item=>item.environment===providerEnvironment(item.provider))
        .map(item=>item.provider));
      const settings=store.published.settings ?? {};
      const pickup=settings.allowPickup===true;
      const shipping=providers.has("melhorenvio") && providerEnvironment("melhorenvio")===mpMode() &&
        typeof settings.originPostalCode==="string" &&
        /^\d{8}$/.test(settings.originPostalCode);
      return { enabled: providers.has("mercadopago") && (pickup || shipping) };
    };
    try {
      const edgeCache = typeof caches === "undefined" ? undefined
        : (caches as CacheStorage & { default?: Cache }).default;
      const result = await readCachedPublicCatalog("status-"+slug, load, {
        enabled: process.env.STOREFRONT_STATUS_CACHE === "on",
        cache: edgeCache,
      });
      return Response.json(result.catalog ?? { enabled: false }, {
        headers: { ...headers, "x-katalu-cache": result.cacheStatus },
      });
    } catch {
      return off();
    }
  }}},
});
