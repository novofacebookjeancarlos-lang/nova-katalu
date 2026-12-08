import {createStart,createMiddleware,createCsrfMiddleware} from "@tanstack/react-start";
import {publicGoogleFeed} from "./features/google-feed/feed-storage.server";
import {resolveCustomDomainRequest} from "./features/custom-domain/domain-routing.server";
import {canonicalPageUrl,publicStoreDomain} from "./lib/host-routing";
import {legacyMediaResponse} from "./features/security-foundation/legacy-media-route";
import {getMedia} from "./features/commerce/media-service.server";
import {marketplaceCallbackResponse} from "./features/marketplace/oauth-callback.server";

import {withBrowserHeaders} from "./lib/browser-headers";

const browserHeaders = createMiddleware().server(async ({request,next}) => {
  const result = await next();
  return {...result,response:withBrowserHeaders(request,result.response,import.meta.env.VITE_SUPABASE_URL)};
});

const canonicalHosts = createMiddleware().server(async ({request,next}) => {
  const callback=marketplaceCallbackResponse(request);
  if(callback)return callback;
  const media=await legacyMediaResponse(request,getMedia);
  if(media)return media;
  const base = import.meta.env.VITE_USELINK_BASE_DOMAIN?.trim() || publicStoreDomain;
  const feed = await publicGoogleFeed(request,base);
  if(feed)return feed;
  const custom = await resolveCustomDomainRequest(request,base);
  if (custom instanceof Response) return custom;
  if (custom) return next({ context: { storefront: custom } });
  if (request.method !== "GET" && request.method !== "HEAD") return next();
  const url = new URL(request.url);
  const target = canonicalPageUrl(url,base,import.meta.env.VITE_KATALU_CANONICAL_HOSTS==="true");
  if (target) return new Response(null,{status:302,headers:{Location:target.href,"Cache-Control":"no-store","Referrer-Policy":"no-referrer"}});
  return next();
});
export const startInstance = createStart(() => ({
  requestMiddleware:[browserHeaders,createCsrfMiddleware({filter:ctx=>ctx.handlerType==="serverFn"}),canonicalHosts],
}));
