import {createStart,createMiddleware,createCsrfMiddleware} from "@tanstack/react-start";
import {customDomainResponse} from "./features/custom-domain/domain-routing.server";
import {canonicalPageUrl,publicStoreDomain} from "./lib/host-routing";

const canonicalHosts = createMiddleware().server(async ({request,next}) => {
  const base = import.meta.env.VITE_USELINK_BASE_DOMAIN?.trim() || publicStoreDomain;
  const custom = await customDomainResponse(request,base);
  if(custom)return custom;
  if (request.method !== "GET" && request.method !== "HEAD") return next();
  const url = new URL(request.url);
  const target = canonicalPageUrl(url,base,import.meta.env.VITE_KATALU_CANONICAL_HOSTS==="true");
  if (target) return new Response(null,{status:302,headers:{Location:target.href,"Cache-Control":"no-store","Referrer-Policy":"no-referrer"}});
  return next();
});
export const startInstance = createStart(() => ({
  requestMiddleware:[createCsrfMiddleware({filter:ctx=>ctx.handlerType==="serverFn"}),canonicalHosts],
}));
