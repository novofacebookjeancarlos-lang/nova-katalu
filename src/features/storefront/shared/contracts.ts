import type { Catalog } from "../../../lib/catalog";
import type { PublicListingControls } from "./use-public-catalog-listing";
import type { AddVariants } from "./multi-variant";
import type { PublicCheckoutStatus } from "../../storefront-checkout/status-contract";

export type AddProduct = (id: string, quantity?: number) => void;
export type StorefrontProps = {
  catalog: Catalog;
  productId?: string;
  onAdd?: AddProduct;
  onAddMany?: AddVariants;
  onOpenBag?: () => void;
  cartCount?: number;
  preview?: boolean;
  checkoutStatus?: PublicCheckoutStatus;
  listing?: PublicListingControls;
};
