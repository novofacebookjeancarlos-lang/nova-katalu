import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import css from "../styles.css?url";
import tables from "../styles/merchant-tables.css?url";
import typeStyles from "../features/storefront/shared/type.css?url";
import foundation from "../styles/remote-reference-foundation.css?url";
import onboarding from "../styles/remote-reference-onboarding.css?url";
import merchant from "../styles/remote-reference-merchant.css?url";
import control from "../styles/remote-reference-control.css?url";
import settings from "../styles/remote-reference-settings.css?url";
import { brand } from "../lib/brand";

export const Route = createRootRoute({
  head: () => ({ meta: [{ charSet: "utf-8" }, { name: "viewport", content: "width=device-width, initial-scale=1" }, { title: brand.name }], links: [
    { rel: "stylesheet", href: typeStyles },
    { rel: "stylesheet", href: css },
    { rel: "stylesheet", href: tables },
    { rel: "stylesheet", href: foundation },
    { rel: "stylesheet", href: onboarding },
    { rel: "stylesheet", href: merchant },
    { rel: "stylesheet", href: control },
    { rel: "stylesheet", href: settings },
    { rel: "icon", type: "image/webp", href: brand.logo },
  ] }),
  component: () => <html lang="pt-BR"><head><HeadContent /></head><body><Outlet /><Scripts /></body></html>,
});
