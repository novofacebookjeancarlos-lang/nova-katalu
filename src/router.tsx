import { createRouter } from "@tanstack/react-router";
import { publicStoreDomain, internalPageUrl, canonicalPageUrl } from "./lib/host-routing";
import { routeTree } from "./routeTree.gen";

export function getRouter() {
  const domain = import.meta.env.VITE_USELINK_BASE_DOMAIN?.trim() || publicStoreDomain;
  const cutover = import.meta.env.VITE_KATALU_CANONICAL_HOSTS === "true";
  return createRouter({
    routeTree,
    scrollRestoration: true,
    rewrite: {
      input: ({ url }) => internalPageUrl(url,domain),
      output: ({ url }) => canonicalPageUrl(url,domain,cutover),
    },
  });
}

declare module "@tanstack/react-router" {
  interface Register { router: ReturnType<typeof getRouter> }
}
