import { storefrontHostContext } from "./features/storefront/shared/host-context";
import { PagePending } from "./components/page-pending";
import { createRouter } from "@tanstack/react-router";
import { publicStoreDomain, internalPageUrl, canonicalPageUrl } from "./lib/host-routing";
import { routeTree } from "./routeTree.gen";

export function getRouter() {
  const domain = import.meta.env.VITE_USELINK_BASE_DOMAIN?.trim() || publicStoreDomain;
  const cutover = import.meta.env.VITE_KATALU_CANONICAL_HOSTS === "true";
  const custom = storefrontHostContext();
  return createRouter({
    routeTree,
    scrollRestoration: true,
    defaultPendingComponent: PagePending,
    defaultPendingMs: 150,
    defaultPendingMinMs: 0,
    rewrite: {
      input: ({ url }) => internalPageUrl(url,domain,custom),
      output: ({ url }) => canonicalPageUrl(url,domain,cutover,custom),
    },
  });
}

declare module "@tanstack/react-router" {
  interface Register { router: ReturnType<typeof getRouter> }
}
