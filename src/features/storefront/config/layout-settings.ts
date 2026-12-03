import type { LayoutId } from "./defaults";

export type SectionId = "banner" | "categories" | "products";
export type LayoutSettings = {
  columns?: number;
  showRelated?: boolean;
  sections?: SectionId[];
};

export const sectionNames: Record<SectionId, string> = {
  banner: "Banner", categories: "Categorias", products: "Produtos",
};

export const layoutSettings: Record<LayoutId, { columns: number; max: number; sections: SectionId[]; bag: "side" | "page" | "bottom" }> = {
  geral: { columns: 5, max: 6, sections: ["categories", "banner", "products"], bag: "side" },
  colecoes: { columns: 3, max: 4, sections: ["banner", "categories", "products"], bag: "page" },
  fitness: { columns: 4, max: 5, sections: ["banner", "categories", "products"], bag: "side" },
  sneakers: { columns: 3, max: 4, sections: ["banner", "categories", "products"], bag: "page" },
  rituais: { columns: 4, max: 5, sections: ["banner", "categories", "products"], bag: "bottom" },
  classico: { columns: 4, max: 4, sections: ["banner", "categories", "products"], bag: "side" },
};
