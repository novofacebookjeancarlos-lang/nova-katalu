import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import css from "../styles.css?url";
import tables from "../styles/merchant-tables.css?url";
import typeStyles from "../features/storefront/shared/type.css?url";
import foundation from "../styles/remote-reference-foundation.css?url";
import onboarding from "../styles/remote-reference-onboarding.css?url";
import merchant from "../styles/remote-reference-merchant.css?url";
import control from "../styles/remote-reference-control.css?url";
import settings from "../styles/remote-reference-settings.css?url";
import identity from "../styles/brand.css?url";
import { BrandLink } from "../components/brand-link";
import { brand } from "../lib/brand";

export const Route = createRootRoute({
  head: () => ({ meta: [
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
    { rel: "stylesheet", href: typeStyles },
    { rel: "stylesheet", href: css },
    { rel: "stylesheet", href: tables },
    { rel: "stylesheet", href: foundation },
    { rel: "stylesheet", href: onboarding },
    { rel: "stylesheet", href: merchant },
    { rel: "stylesheet", href: control },
    { rel: "stylesheet", href: settings },
    { rel: "stylesheet", href: identity },
    { rel: "icon", type: "image/png", sizes: "16x16", href: "/brand/favicon-16.png" },
    { rel: "icon", type: "image/png", sizes: "32x32", href: "/brand/favicon-32.png" },
    { rel: "apple-touch-icon", sizes: "180x180", href: "/brand/apple-touch-icon.png" },
    { rel: "manifest", href: "/brand/katalu.webmanifest" },
  ] }),
  notFoundComponent: () => <main className="shell"><BrandLink /><h1>Página não encontrada</h1></main>,
  component: () => <html lang="pt-BR"><head><HeadContent /></head><body><Outlet /><Scripts /></body></html>,
});
