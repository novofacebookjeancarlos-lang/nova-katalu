import { defaultTheme, type Catalog, type Layout, type SalesMode } from "./catalog";

type Category = { name: string; products: string[]; options: string[]; price: number };
type Demo = { layout: Layout; slug: string; name: string; segment: string; accent: string; mode: SalesMode; categories: Category[] };

export const storeDemos: Demo[] = [
  { layout: "moda", slug: "~moda", name: "Trama Solar", segment: "Coleção de verão", accent: "#783821", mode: "catalog", categories: [
    { name: "Blusas", products: ["Camisa Linho Areia", "Blusa Maré", "Camisa Brisa", "Blusa Aurora", "Camisa Solana"], options: ["P", "M", "G", "GG"], price: 11990 },
    { name: "Calças", products: ["Calça Reta Dunas", "Pantalona Orla", "Calça Alfaiataria Nativa", "Calça Costa", "Calça Linho Horizonte"], options: ["36", "38", "40", "42"], price: 15990 },
    { name: "Vestidos", products: ["Vestido Terracota", "Vestido Midi Pôr do Sol", "Vestido Jasmim", "Vestido Longo Caju", "Vestido Flor de Sal"], options: ["P", "M", "G", "GG"], price: 18990 },
    { name: "Bolsas", products: ["Bolsa Palha Orla", "Bolsa Tiracolo Alba", "Bolsa Trama", "Bolsa Praia Sombra", "Bolsa Mini Castanha"], options: ["Padrão"], price: 8990 },
  ] },
  { layout: "esporte", slug: "~esporte", name: "Ritmo", segment: "Tênis e sneakers", accent: "#343827", mode: "storefront", categories: [
    { name: "Casual", products: ["Tênis Rua 01", "Tênis Quadra", "Tênis Centro", "Tênis Pista", "Tênis Estação"], options: ["36", "38", "40", "42", "44"], price: 24990 },
    { name: "Corrida", products: ["Tênis Fluxo 5K", "Tênis Asfalto 10K", "Tênis Giro Leve", "Tênis Sprint", "Tênis Longão"], options: ["36", "38", "40", "42", "44"], price: 32990 },
    { name: "Treino", products: ["Tênis Base", "Tênis Impacto", "Tênis Firme", "Tênis Eixo", "Tênis Pulso"], options: ["36", "38", "40", "42", "44"], price: 27990 },
    { name: "Skate", products: ["Tênis Lona 92", "Tênis Rampa", "Tênis Slide", "Tênis Borda", "Tênis Manual"], options: ["36", "38", "40", "42", "44"], price: 21990 },
  ] },
  { layout: "beleza", slug: "~beleza", name: "Casa Âmbar", segment: "Beleza e perfumaria", accent: "#783b59", mode: "storefront", categories: [
    { name: "Séruns", products: ["Sérum Orvalho", "Sérum Lumina", "Sérum Néctar", "Sérum Rosa", "Sérum Alvorada"], options: ["30 ml"], price: 7990 },
    { name: "Hidratação", products: ["Creme Nuvem", "Creme Flor de Aveia", "Bálsamo Macadâmia", "Creme Camélia", "Creme Toque de Seda"], options: ["50 g"], price: 6990 },
    { name: "Maquiagem", products: ["Batom Amora", "Batom Chá Rosa", "Batom Canela", "Batom Cacau", "Batom Cereja"], options: ["4 g"], price: 4590 },
    { name: "Perfumaria", products: ["Perfume Âmbar", "Perfume Chuva de Verão", "Perfume Madeira Doce", "Perfume Íris", "Perfume Jardim Noturno"], options: ["50 ml", "100 ml"], price: 16990 },
  ] },
];

export function getStoreDemo(slug: string): Catalog | undefined {
  const target = slug === "demonstracao" || slug === "demonstracao-atelier" ? "~moda" : slug;
  const demo = storeDemos.find(item => item.slug === target);
  if (!demo) return;
  const base = `/store-demos/${demo.layout}`;
  const categories = demo.categories.map((category, group) => category.products.map((name, index) => {
    const id = `${demo.layout}-${group + 1}-${index + 1}`;
    const price = category.price + index * 1000;
    return {
      id, name, category: category.name,
      description: `${name} faz parte da seleção de ${category.name.toLocaleLowerCase("pt-BR")} da ${demo.name}.`,
      price_cents: price, sale_price_cents: index % 2 === 0 ? price - 1500 : null,
      photos: [`${base}-${group + 1}-${index + 1}.webp`],
      variants: category.options.map((label, i) => ({ id: `${id}-${i + 1}`, label, stock: 5 + i, price_cents: null })),
    };
  }));
  return {
    id: "demo", slug: demo.slug, sales_mode: demo.mode,
    theme: { ...defaultTheme, layout: demo.layout, name: demo.name, segment: demo.segment, accent: demo.accent, banner: `${base}-banner.webp` },
    products: categories[0].flatMap((_, index) => categories.map(category => category[index])),
  };
}

export function demoStorePath(layout: Layout) {
  return `/loja/${storeDemos.find(demo => demo.layout === layout)!.slug}`;
}
