import type { LayoutId } from "./defaults";
import type { CatalogBuilder } from "./builder";

export type SectionId = "banner" | "categories" | "products";
export type LayoutSettings = {
  builder?: CatalogBuilder;
  premiumHomeProductIds?: string[];
  premiumCategoryOrder?: string[];
  columns?: number;
  showRelated?: boolean;
  sections?: SectionId[];
  desktopBanners?: string[];
  mobileBanners?: string[];
  /** V2 banner positions: empty string deliberately clears a legacy slot. */
  heroDesktop?: string;
  heroMobile?: string;
  middleDesktop?: string;
  middleMobile?: string;
  bottomDesktop?: string;
  bottomMobile?: string;
  /** Visual header copy only; checkout owns real offers and discounts. */
  /** Existing active merchant coupon displayed on the storefront after server verification. */
  v2FeaturedCoupon?: string;
  v2TopMessage?: string;
  v2TopBackground?: string;
  v2HeaderBackground?: string;
  v2HeaderAccent?: string;
  v2DispatchMessage?: string;
  v2ShowDispatch?: boolean;
  v2ShowPickup?: boolean;
  v2ShowPayment?: boolean;
  v2ShowReturns?: boolean;
  /** Text and section options exclusive to Vitrine V2. */
  launchTitle?: string;
  launchSubtitle?: string;
  categoryTitle?: string;
  collectionTitle?: string;
  collectionLinkLabel?: string;
  showCollectionTiles?: boolean;
  showCategoryRows?: boolean;
  showShippingBlock?: boolean;
  showFaqBlock?: boolean;
  /** Catálogo clássico: independent copy and optional inline campaign images. */
  departmentTitle?: string;
  productsTitle?: string;
  middleBanner?: string;
  bottomBanner?: string;
};

export const sectionNames: Record<SectionId, string> = {
  banner: "Banner", categories: "Categorias", products: "Produtos",
};

export const layoutSettings: Record<LayoutId, { columns: number; max: number; sections: SectionId[]; bag: "side" | "page" | "bottom" }> = {
  "premium-cosmeticos": { columns: 3, max: 5, sections: ["banner","categories","products"], bag: "side" },
  "premium-perfumaria": { columns: 4, max: 5, sections: ["banner","categories","products"], bag: "side" },
  "premium-showroom": { columns: 3, max: 5, sections: ["banner","categories","products"], bag: "side" },
  "premium-masculino": { columns: 3, max: 5, sections: ["banner","categories","products"], bag: "side" },
  colecoes: { columns: 3, max: 5, sections: ["banner", "categories", "products"], bag: "page" },
  vitrine2: { columns: 4, max: 5, sections: ["banner", "products", "categories"], bag: "side" },
  classico: { columns: 4, max: 5, sections: ["banner", "categories", "products"], bag: "side" },
};
