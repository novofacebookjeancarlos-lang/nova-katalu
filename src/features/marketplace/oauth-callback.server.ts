import {publicStoreDomain} from "../../lib/host-routing.ts";
import type {MarketplaceChannel} from "./contract.ts";

const origin="https://app."+publicStoreDomain;
const prefix="/api/integrations/marketplace/callback/";
const paths:Readonly<Record<MarketplaceChannel,string>>=Object.freeze({
  mercado_livre:prefix+"mercado-livre",
  tiktok_shop:prefix+"tiktok-shop",
  shopee:prefix+"shopee",
});

/** Fixed registered redirect URIs; independent of tenant, mode and request input. */
export function marketplaceRedirectUri(channel:MarketplaceChannel):string{
  return origin+paths[channel];
}

const headers={
  "Cache-Control":"private, no-store",
  "Content-Type":"text/plain; charset=utf-8",
  "Referrer-Policy":"no-referrer",
  "X-Content-Type-Options":"nosniff",
  "Content-Security-Policy":"default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  "X-Robots-Tag":"noindex, nofollow",
};
function reply(request:Request,status:number,message:string,extra:Record<string,string>={}){
  return new Response(request.method==="HEAD"?null:message,{status,headers:{...headers,...extra}});
}

/** One fixed callback ingress for three channels. Registration of a redirect
 * URI is not authorization to exchange codes. Until the official adapter,
 * credentials and sandbox authorization are complete, every actual callback
 * is rejected without reading a body, persisting data or forwarding secrets.
 * A bare GET/HEAD explicitly identifies the public registration address.
 * No dependency on the legacy MP/ME OAuth handlers or their flags. */
export function marketplaceCallbackResponse(request:Request):Response|undefined{
  const url=new URL(request.url);
  if(!url.pathname.startsWith(prefix))return undefined;
  const channel=(Object.keys(paths) as MarketplaceChannel[]).find(c=>paths[c]===url.pathname);
  if(url.origin!==origin||url.username||url.password||!channel)
    return reply(request,404,"Endereço de integração indisponível.");
  if(request.method!=="GET"&&request.method!=="HEAD")
    return reply(request,405,"Método não permitido.",{Allow:"GET, HEAD"});
  if(url.search||url.hash)
    return reply(request,503,"Autorização ainda indisponível. O marketplace não foi homologado. Nenhuma conta foi conectada.");
  return reply(request,200,"Katáluu — endereço de redirecionamento OAuth. Cadastro do aplicativo em preparação; conexão de vendedores ainda desativada.");
}
