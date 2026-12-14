import { createFileRoute } from "@tanstack/react-router";
import { getStoreDemo } from "../features/storefront/demo/catalogs";
import { isCatalogUuid, readPublicCatalogWindow, type PublicCatalogWindow } from "../features/storefront/shared/public-catalog-window";

export const Route = createFileRoute("/loja/$slug/produto/$product")({
  loader: async ({ params, parentMatchPromise, abortController }) => {
    if (getStoreDemo(params.slug) || !isCatalogUuid(params.product)) return null;
    const parent = (await parentMatchPromise)?.loaderData as PublicCatalogWindow | null | undefined;
    if (parent === null || parent?.requestedProduct === params.product) return parent;
    return readPublicCatalogWindow(params.slug, { product_ref: params.product }, abortController.signal);
  },
  component: () => null,
});
