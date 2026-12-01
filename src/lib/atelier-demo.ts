import { defaultTheme, type Catalog } from "./catalog";

const photo = (name: string) => `/atelier/${name}.webp`;
const items = [
  ["camisa", "Camisa Linho Natural", "Camisas", 18990, 15990, ["camisa", "costas", "punho"]],
  ["calca", "Calça Reta de Linho", "Calças", 21990, null, ["calca"]],
  ["vestido", "Vestido Midi Preto", "Vestidos", 24990, 19990, ["vestido"]],
  ["bolsa", "Bolsa Couro Caramelo", "Acessórios", 15990, null, ["bolsa"]],
  ["azul", "Camisa Linho Azul", "Camisas", 18990, null, ["azul"]],
] as const;

export const atelierDemo: Catalog = {
  sales_mode: "storefront",
  id: "demo",
  slug: "demonstracao-atelier",
  theme: { ...defaultTheme, name: "Ateliê Forma", segment: "Moda contemporânea", layout: "atelier", banner: photo("banner") },
  products: items.map(([id, name, category, price_cents, sale_price_cents, photos]) => ({
    id, name, category, price_cents, sale_price_cents, photos: photos.map(photo),
    description: id === "camisa" ? "Camisa em linho com caimento leve, abotoamento frontal e punhos ajustados. Uma peça versátil para compor seus looks." : `${name} da coleção Ateliê Forma.`,
    variants: (id === "bolsa" ? ["Único"] : ["P", "M", "G"]).map((size, index) => ({
      id: `${id}-${size}`, label: size, attributes: { Tamanho: size }, stock: index === 2 ? 0 : 8, price_cents: null,
    })),
  })),
};
