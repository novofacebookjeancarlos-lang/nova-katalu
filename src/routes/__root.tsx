import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import css from "../styles.css?url";
import foundation from "../styles/remote-reference-foundation.css?url";
import onboarding from "../styles/remote-reference-onboarding.css?url";
import merchant from "../styles/remote-reference-merchant.css?url";
import control from "../styles/remote-reference-control.css?url";
import settings from "../styles/remote-reference-settings.css?url";
import { brand } from "../lib/brand";

export const Route = createRootRoute({
  head: () => ({ meta: [{ charSet: "utf-8" }, { name: "viewport", content: "width=device-width, initial-scale=1" }, { title: brand.name }], links: [
    { rel: "preconnect", href: "https://fonts.googleapis.com" },
    { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
    { rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&display=swap" },
    { rel: "stylesheet", href: css },
    { rel: "stylesheet", href: foundation },
    { rel: "stylesheet", href: onboarding },
    { rel: "stylesheet", href: merchant },
    { rel: "stylesheet", href: control },
    { rel: "stylesheet", href: settings },
    { rel: "icon", type: "image/webp", href: brand.logo },
  ] }),
  component: () => <html lang="pt-BR"><head><HeadContent /></head><body><Outlet /><Scripts /></body></html>,
});
