import { createRootRoute, HeadContent, Outlet, Scripts, useLocation } from "@tanstack/react-router";
import css from "../styles.css?url";
import pendingCss from "../components/page-pending.css?inline";
import { useEffect,useState } from "react";
import { RefreshCw,ArrowLeft,AlertCircle } from "lucide-react";
import "./route-recovery.css";
import { MerchantFoundationContext } from "../ui/island";
import { AdminCriticalLinks, MerchantNoticeStack } from "../ui/patterns/layout";
import { NavigationProgress } from "../ui/vitrina/motion/progress";
import { ActionFeedbackProvider } from "../ui/vitrina/action-feedback";
import { BrandLink } from "../components/brand-link";
import { PlatformSupportLink } from "../components/platform-support-link";
import { storefrontHostContext } from "../features/storefront/shared/host-context";
import { brand } from "../lib/brand";

function PlatformSupport() {
  const pathname = useLocation({ select: (location) => location.pathname });
  if (storefrontHostContext() || pathname.startsWith("/loja/")) return null;

  if(pathname==="/painel")return <div className="pt-support-desktop"><nav className="ui-root pt-support-region" aria-label="Suporte da plataforma"><PlatformSupportLink foundation/></nav></div>;
  return <nav aria-label="Suporte da plataforma"><PlatformSupportLink/></nav>;
}

function PlatformDocument(){
  const pathname=useLocation({select:location=>location.pathname});
  const platform=!storefrontHostContext()&&!/^\/(?:loja|l)(?:\/|$)/.test(pathname);
  const admin=platform&&["/painel","/control","/conta","/onboarding","/acesso","/confirmar-email","/recuperar-senha","/revenda","/revenda-entrada","/privacidade/solicitacoes"].includes(pathname);
  return <html lang="pt-BR"><head><style data-page-pending-critical>{pendingCss}</style><HeadContent />{admin&&<AdminCriticalLinks merchant={pathname==="/painel"}/>}</head><body className={platform&&pathname==="/painel"?"ui-root":undefined} data-merchant-document={platform&&pathname==="/painel"?"":undefined} data-admin-document={admin?"":undefined} data-platform-controls={platform?"":undefined}><ActionFeedbackProvider renderNotices={platform&&pathname==="/painel"?(notices,dismiss)=><MerchantNoticeStack notices={notices} dismiss={dismiss}/>:undefined}><NavigationProgress merchant={platform&&pathname==="/painel"}/><MerchantFoundationContext.Provider value={platform&&pathname==="/painel"}><Outlet /></MerchantFoundationContext.Provider><PlatformSupport /></ActionFeedbackProvider><Scripts /></body></html>;
}

/** A deployment can retire an old browser chunk. Retry only known asset-load
 * failures, at most once per URL and two-minute window in this tab. */
function RouteRecovery({error,reset}:{error:unknown;reset:()=>void}){
 const [recovering,setRecovering]=useState(false);
 useEffect(()=>{
   if(typeof window==="undefined"||!navigator.onLine)return;
   const message=error instanceof Error?error.message:typeof error==="string"?error:"";
   const assetFailure=/Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|ChunkLoadError|Loading chunk .+ failed|Unable to preload CSS/i.test(message);
   const path=location.pathname;
   const params=new URLSearchParams(location.search);
   const admin=(location.hostname==="app.kataluu.com.br"&&path==="/"&&(!params.has("area")||params.get("area")==="conta"))||path==="/painel"||path==="/conta";
   if(!assetFailure||!admin)return;
   try{
     const key="katalu:route-asset-retry";
     const route=path+"|"+(params.get("secao")??"");
     const previous=JSON.parse(sessionStorage.getItem(key)||"null");
     if(previous?.route===route&&Date.now()-previous.at<120000)return;
     sessionStorage.setItem(key,JSON.stringify({route,at:Date.now()}));
     setRecovering(true);
     location.reload();
   }catch{/* Storage unavailable: keep the explicit recovery action. */}
 },[error]);
 return <main className="route-recovery" role="alert">
   <BrandLink/>
   <section className="route-recovery-card">
     <span className="route-recovery-icon"><AlertCircle aria-hidden="true"/></span>
     <h1>{recovering?"Reconectando ao painel…":"Não conseguimos abrir esta página"}</h1>
     <p>{recovering?"Estamos carregando a versão atual da plataforma.":"Você pode tentar carregar a mesma página novamente. Seus dados salvos continuam na sua conta."}</p>
     {!recovering&&<div className="route-recovery-actions"><button className="route-recovery-primary" type="button" onClick={()=>{if(typeof window!=="undefined")location.reload();else reset();}}><RefreshCw aria-hidden="true"/>Tentar novamente</button><a href="/"><ArrowLeft aria-hidden="true"/>Voltar ao início</a></div>}
   </section>
 </main>;
}
export const Route = createRootRoute({
  head: ({matches}) => ({ meta: [
    { name: "katalu-storefront", content: storefrontHostContext()?.slug },
    { charSet: "utf-8" }, { name: "viewport", content: "width=device-width, initial-scale=1" },
    { title: brand.name }, { name: "description", content: brand.description },
    { name: "application-name", content: brand.name },
    { property: "og:site_name", content: brand.name },
    { property: "og:title", content: brand.name },
    { property: "og:description", content: brand.description },
    { property: "og:image", content: brand.sharingImage },
    { property: "og:image:alt", content: brand.name },
    { name: "twitter:card", content: "summary_large_image" },
  ], links: [
    ...(!storefrontHostContext()&&matches.some(match=>String(match.routeId)==="/painel")?[]:[{ rel: "stylesheet", href: css }]),
    { rel: "icon", type: "image/png", sizes: "16x16", href: "/brand/favicon-16.png" },
    { rel: "icon", type: "image/png", sizes: "32x32", href: "/brand/favicon-32.png" },
    { rel: "apple-touch-icon", sizes: "180x180", href: "/brand/apple-touch-icon.png" },
    { rel: "manifest", href: "/brand/katalu.webmanifest" },
  ] }),
  errorComponent: ({error,reset}) => <RouteRecovery error={error} reset={reset}/>,
  notFoundComponent: () => <main className="shell"><BrandLink /><h1>Página não encontrada</h1><p>Confira o endereço ou volte à página inicial.</p><a href="/">Voltar ao início</a></main>,
  component: PlatformDocument,
});
