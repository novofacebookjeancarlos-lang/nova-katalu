import { defaultTheme, type Catalog, type SalesMode } from "../../../lib/catalog";

import type { LayoutId } from "../config/defaults";

type Category = { name: string; products: string[]; options: string[]; price: number };
type Demo = { layout: LayoutId; media: string; slug: string; name: string; segment: string; headline: string; accent: string; mode: SalesMode; categories: Category[] };

export const storeDemos: Demo[] = [
  { layout: "geral", media: "geral", slug: "~geral", name: "Casa Estação", segment: "Casa, escritório e presentes", headline: "Escolhas para todos os dias", accent: "#193e76", mode: "catalog", categories: [
    { name: "Casa e mesa", products: ["Caneca Índigo", "Jarra Canelada", "Tigela Maré", "Tábua Carvalho", "Vaso Areia"], options: ["Padrão"], price: 4990 },
    { name: "Escritório", products: ["Caderno Oceano", "Luminária Mesa", "Relógio Aurora", "Estojo Azul", "Organizador Dourado"], options: ["Padrão"], price: 6990 },
    { name: "Dia a dia", products: ["Bolsa de Lona", "Garrafa Estação", "Guarda-chuva Marinho", "Fone Marfim", "Bolsa Térmica Azul"], options: ["Padrão"], price: 7990 },
    { name: "Presentes", products: ["Vela Baunilha", "Kit Sabonetes", "Difusor Casa", "Suculenta em Vaso", "Manta Maré"], options: ["Padrão"], price: 5490 },
  ] },
  { layout: "fitness", media: "fitness", slug: "~fitness", name: "Carga Ativa", segment: "Suplementos, snacks e acessórios de treino", headline: "Prepare seu próximo treino", accent: "#17664a", mode: "storefront", categories: [
    { name: "Proteínas", products: ["Whey Cacau", "Whey Baunilha", "Whey Morango", "Whey Cookies", "Whey Banana"], options: ["450 g", "900 g"], price: 8990 },
    { name: "Creatina", products: ["Creatina Pura", "Creatina Micronizada", "Creatina em Cápsulas", "Creatina Mix", "Creatina Pro"], options: ["150 g", "300 g"], price: 6590 },
    { name: "Pré-treinos", products: ["Pré-treino Cítrico", "Pré-treino Melancia", "Pré-treino Uva", "Pré-treino Tropical", "Pré-treino Frutas"], options: ["150 g", "300 g"], price: 7490 },
    { name: "Acessórios e snacks", products: ["Coqueteleira Compacta", "Coqueteleira Pro", "Coqueteleira Verde", "Barra de Cacau", "Cookie Proteico"], options: ["Padrão"], price: 2490 },
  ] },
  { layout: "colecoes", media: "moda", slug: "~colecoes", name: "Trama Solar", segment: "Coleção de verão", headline: "Vista os dias de sol", accent: "#783821", mode: "catalog", categories: [
    { name: "Blusas", products: ["Camisa Linho Areia", "Blusa Maré", "Camisa Brisa", "Blusa Aurora", "Camisa Solana"], options: ["P", "M", "G", "GG"], price: 11990 },
    { name: "Calças", products: ["Calça Reta Dunas", "Pantalona Orla", "Calça Alfaiataria Nativa", "Calça Costa", "Calça Linho Horizonte"], options: ["36", "38", "40", "42"], price: 15990 },
    { name: "Vestidos", products: ["Vestido Terracota", "Vestido Midi Pôr do Sol", "Vestido Jasmim", "Vestido Longo Caju", "Vestido Flor de Sal"], options: ["P", "M", "G", "GG"], price: 18990 },
    { name: "Bolsas", products: ["Bolsa Palha Orla", "Bolsa Tiracolo Alba", "Bolsa Trama", "Bolsa Praia Sombra", "Bolsa Mini Castanha"], options: ["Padrão"], price: 8990 },
  ] },
  { layout: "sneakers", media: "esporte", slug: "~sneakers", name: "Ritmo", segment: "Tênis e sneakers", headline: "O próximo passo é seu", accent: "#343827", mode: "storefront", categories: [
    { name: "Casual", products: ["Tênis Rua 01", "Tênis Quadra", "Tênis Centro", "Tênis Pista", "Tênis Estação"], options: ["36", "38", "40", "42", "44"], price: 24990 },
    { name: "Corrida", products: ["Tênis Fluxo 5K", "Tênis Asfalto 10K", "Tênis Giro Leve", "Tênis Sprint", "Tênis Longão"], options: ["36", "38", "40", "42", "44"], price: 32990 },
    { name: "Treino", products: ["Tênis Base", "Tênis Impacto", "Tênis Firme", "Tênis Eixo", "Tênis Pulso"], options: ["36", "38", "40", "42", "44"], price: 27990 },
    { name: "Skate", products: ["Tênis Lona 92", "Tênis Rampa", "Tênis Slide", "Tênis Borda", "Tênis Manual"], options: ["36", "38", "40", "42", "44"], price: 21990 },
  ] },
  { layout: "rituais", media: "beleza", slug: "~rituais", name: "Casa Âmbar", segment: "Beleza e perfumaria", headline: "Seu ritual, do seu jeito", accent: "#783b59", mode: "storefront", categories: [
    { name: "Séruns", products: ["Sérum Orvalho", "Sérum Lumina", "Sérum Néctar", "Sérum Rosa", "Sérum Alvorada"], options: ["30 ml"], price: 7990 },
    { name: "Hidratação", products: ["Creme Nuvem", "Creme Flor de Aveia", "Bálsamo Macadâmia", "Creme Camélia", "Creme Toque de Seda"], options: ["50 g"], price: 6990 },
    { name: "Maquiagem", products: ["Batom Amora", "Batom Chá Rosa", "Batom Canela", "Batom Cacau", "Batom Cereja"], options: ["4 g"], price: 4590 },
    { name: "Perfumaria", products: ["Perfume Âmbar", "Perfume Chuva de Verão", "Perfume Madeira Doce", "Perfume Íris", "Perfume Jardim Noturno"], options: ["50 ml", "100 ml"], price: 16990 },
  ] },
];

const demoDescriptions: Record<LayoutId, string[]> = {
  geral: ["Peças para servir e arrumar a mesa no dia a dia.", "Objetos para organizar a mesa de trabalho.", "Acessórios para levar na bolsa, na mochila ou no carro.", "Itens para presentear e decorar a casa."],
  colecoes: ["Use com alfaiataria ou jeans. Compare os tamanhos disponíveis antes de escolher.", "Combine com as blusas da coleção. Confira a numeração disponível.", "Combine com sandália baixa durante o dia ou acessórios para sair à noite.", "Combine com peças claras e texturas naturais da coleção."],
  fitness: ["Escolha a apresentação disponível antes de adicionar à sacola. Produto demonstrativo.", "Compare as apresentações da vitrine. Produto demonstrativo.", "Confira os sabores e formatos no catálogo de demonstração.", "Acessórios e snacks da seleção de treino, com disponibilidade indicada na vitrine."],
  sneakers: ["Modelo casual para combinar com jeans e roupas do dia a dia. Confira os números disponíveis.", "Linha de corrida com numeração selecionável na vitrine.", "Seleção de modelos para treino. Confira o tamanho antes de adicionar à sacola.", "Tênis da linha skate com as numerações disponíveis acima."],
  rituais: ["Seleção de séruns para a rotina de cuidados. Confira o volume disponível.", "Cuidados para a rotina de hidratação. Confira a apresentação disponível.", "Explore as tonalidades da coleção e confira a apresentação.", "Compare os tamanhos disponíveis para experimentar ou presentear."],
  classico: [],
};

export function getStoreDemo(slug: string): Catalog | undefined {
  if (slug === "~classico") {
    const sample = getStoreDemo("~colecoes");
    if (!sample) return;
    return { ...sample, slug, theme: { ...sample.theme, layoutId: "classico", settings: {} } };
  }
  const target = slug === "demonstracao" ? "~geral" : slug;
  const demo = storeDemos.find(item => item.slug === target);
  if (!demo) return;
  const base = `/store-demos/${demo.media}`;
  const categories = demo.categories.map((category, group) => category.products.map((name, index) => {
    const id = `${demo.layout}-${group + 1}-${index + 1}`;
    const price = category.price + index * 1000;
    return {
      id, name, category: category.name,
      description: demoDescriptions[demo.layout][group],
      price_cents: price, sale_price_cents: index % 2 === 0 ? price - 1500 : null,
      photos: [demo.layout === "fitness" && group < 3 ? `${base}-${group + 1}-${index + 1}-retail.svg` : `${base}-${group + 1}-${index + 1}.webp`],
      variants: category.options.map((label, i) => ({ id: `${id}-${i + 1}`, label, stock: demo.layout === "sneakers" && (index + i) % 7 === 6 ? 0 : 5 + i, price_cents: null })),
    };
  }));
  return {
    id: "demo", slug: demo.slug, sales_mode: demo.mode,
    theme: { ...defaultTheme, layoutId: demo.layout, settings: { pixPercent: 5, installments: 3 }, name: demo.name, segment: demo.segment, font: demo.layout === "colecoes" || demo.layout === "rituais" ? "editorial" : "moderno", headline: demo.headline, accent: demo.accent, banner: `${base}-retail-banner.svg` },
    products: categories[0].flatMap((_, index) => categories.map(category => category[index])),
  };
}
