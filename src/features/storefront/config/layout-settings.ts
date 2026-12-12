import type { LayoutId } from "./defaults";

export type SectionId = "banner" | "categories" | "products";
export type LayoutSettings = {
  columns?: number;
  showRelated?: boolean;
  sections?: SectionId[];
  desktopBanners?: string[];
  mobileBanners?: string[];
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
  colecoes: { columns: 3, max: 5, sections: ["banner", "categories", "products"], bag: "page" },
  vitrine2: { columns: 4, max: 5, sections: ["banner", "products", "categories"], bag: "side" },
  classico: { columns: 4, max: 5, sections: ["banner", "categories", "products"], bag: "side" },
};
