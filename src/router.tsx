import { createRouter } from "@tanstack/react-router";
import { publicStoreDomain, resolveHost } from "./lib/host-routing";
import { routeTree } from "./routeTree.gen";

export function getRouter() {
  const domain = import.meta.env.VITE_USELINK_BASE_DOMAIN?.trim() || publicStoreDomain;
  return createRouter({
    routeTree,
    scrollRestoration: true,
    rewrite: {
      input: ({ url }) => {
        const host = resolveHost(url.hostname, domain);
        if (host.kind !== "store") return;
        const prefix = `/loja/${host.slug}`;
        if (url.pathname === "/") url.pathname = prefix;
        else if (url.pathname.startsWith("/produto/")) url.pathname = prefix + url.pathname;
        else return;
        return url;
      },
      output: ({ url }) => {
        const host = resolveHost(url.hostname, domain);
        if (host.kind !== "store") return;
        const prefix = `/loja/${host.slug}`;
        if (url.pathname === prefix || url.pathname.startsWith(prefix + "/produto/")) {
          url.pathname = url.pathname.slice(prefix.length) || "/";
          return url;
        }
      },
    },
  });
}

declare module "@tanstack/react-router" {
  interface Register { router: ReturnType<typeof getRouter> }
}
