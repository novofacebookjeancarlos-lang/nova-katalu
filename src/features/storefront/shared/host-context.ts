import { createIsomorphicFn, getGlobalStartContext } from "@tanstack/react-start";
import { validStoreSlug, type StorefrontHost } from "../../../lib/host-routing";

export const storefrontHostContext = createIsomorphicFn()
  .server((): StorefrontHost | undefined => getGlobalStartContext()?.storefront)
  .client((): StorefrontHost | undefined => {
    const slug = document.querySelector<HTMLMetaElement>('meta[name="katalu-storefront"]')?.content;
    if (slug && validStoreSlug(slug)) return { host: window.location.hostname, slug };
  });
