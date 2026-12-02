import {createStart,createMiddleware,createCsrfMiddleware} from "@tanstack/react-start";
import {canonicalPageUrl,publicStoreDomain} from "./lib/host-routing";

const canonicalHosts = createMiddleware().server(async ({request,next}) => {
  if (request.method !== "GET" && request.method !== "HEAD") return next();
  const url = new URL(request.url);
  const base = import.meta.env.VITE_USELINK_BASE_DOMAIN?.trim() || publicStoreDomain;
  const target = canonicalPageUrl(url,base,import.meta.env.VITE_KATALU_CANONICAL_HOSTS==="true");
  if (target) return new Response(null,{status:302,headers:{Location:target.href,"Cache-Control":"no-store","Referrer-Policy":"no-referrer"}});
  return next();
});
export const startInstance = createStart(() => ({
  requestMiddleware:[createCsrfMiddleware({filter:ctx=>ctx.handlerType==="serverFn"}),canonicalHosts],
}));
