import { createRootRoute, HeadContent, Outlet, Scripts, useLocation } from "@tanstack/react-router";
import css from "../styles.css?url";
import { NavigationProgress } from "../ui/vitrina/motion/progress";
import { ActionFeedbackProvider } from "../ui/vitrina/action-feedback";
import { BrandLink } from "../components/brand-link";
import { storefrontHostContext } from "../features/storefront/shared/host-context";
import { brand } from "../lib/brand";

function PlatformSupport() {
  const pathname = useLocation({ select: (location) => location.pathname });
  if (storefrontHostContext() || pathname.startsWith("/loja/")) return null;

  return <nav aria-label="Suporte da plataforma"><a className="platform-support" data-platform-support-link="" href="https://wa.me/5562992513595"
    aria-label="Suporte da Katáluu pelo WhatsApp" target="_blank" rel="noopener noreferrer">
    <span>Suporte</span>
    <img src="/storefront-brands/whatsapp.svg" alt="" width={28} height={28} />
  </a></nav>;
}

function PlatformDocument(){
  const pathname=useLocation({select:location=>location.pathname});
  const platform=!storefrontHostContext()&&!/^\/(?:loja|l)(?:\/|$)/.test(pathname);
  return <html lang="pt-BR"><head><HeadContent /></head><body data-platform-controls={platform?"":undefined}><ActionFeedbackProvider><NavigationProgress/><Outlet /><PlatformSupport /></ActionFeedbackProvider><Scripts /></body></html>;
}

export const Route = createRootRoute({
  head: () => ({ meta: [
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
    { rel: "stylesheet", href: css },
    { rel: "icon", type: "image/png", sizes: "16x16", href: "/brand/favicon-16.png" },
    { rel: "icon", type: "image/png", sizes: "32x32", href: "/brand/favicon-32.png" },
    { rel: "apple-touch-icon", sizes: "180x180", href: "/brand/apple-touch-icon.png" },
    { rel: "manifest", href: "/brand/katalu.webmanifest" },
  ] }),
  errorComponent: ({ reset }) => <main className="shell" role="alert">
    <BrandLink />
    <h1>Não foi possível carregar esta página</h1>
    <p>Tente novamente. Se o problema continuar, volte à página inicial.</p>
    <button type="button" onClick={reset}>Tentar novamente</button>{" "}
    <a href="/">Voltar ao início</a>
  </main>,
  notFoundComponent: () => <main className="shell"><BrandLink /><h1>Página não encontrada</h1><p>Confira o endereço ou volte à página inicial.</p><a href="/">Voltar ao início</a></main>,
  component: PlatformDocument,
});
