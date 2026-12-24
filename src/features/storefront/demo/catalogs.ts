import { defaultTheme, type Catalog, type SalesMode } from "../../../lib/catalog";

import { beautyDemo } from "./beauty";
import { premiumShowroomDemo } from "./premium-showroom";
import { footballDemo } from "./football";
import { premiumMenswearDemo } from "./premium-menswear";
import type { LayoutId } from "../config/defaults";

type Category = { name: string; products: string[]; options: string[]; price: number };
type Demo = { layout: LayoutId; media: string; slug: string; name: string; segment: string; headline: string; accent: string; mode: SalesMode; categories: Category[] };

export const storeDemos: Demo[] = [
  {layout:"vitrine2",media:"esporte",slug:"~vitrine2",name:"Ritmo",segment:"Tênis",headline:"Seu próximo passo",accent:"#0a5cff",mode:"storefront",
   categories:["Casual","Corrida","Treino","Skate"].map((name,i)=>({
     name,price:[23990,31990,27990,19990][i],options:["36","37","38","39","40","41","42"],
     products:["Street","Motion","Pulse","Urban","Core"].map(model=>"Tênis "+name+" "+model)
   }))},
  { layout: "classico", media: "geral", slug: "~classico", name: "Casa Estação", segment: "Casa, escritório e presentes", headline: "Escolhas para todos os dias", accent: "#193e76", mode: "catalog", categories: [
    { name: "Casa e mesa", products: ["Caneca Índigo", "Jarra Canelada", "Tigela Maré", "Tábua Carvalho", "Vaso Areia"], options: ["Padrão"], price: 4990 },
    { name: "Escritório", products: ["Caderno Oceano", "Luminária Mesa", "Relógio Aurora", "Estojo Azul", "Organizador Dourado"], options: ["Padrão"], price: 6990 },
    { name: "Dia a dia", products: ["Bolsa de Lona", "Garrafa Estação", "Guarda-chuva Marinho", "Fone Marfim", "Bolsa Térmica Azul"], options: ["Padrão"], price: 7990 },
    { name: "Presentes", products: ["Vela Baunilha", "Kit Sabonetes", "Difusor Casa", "Suculenta em Vaso", "Manta Maré"], options: ["Padrão"], price: 5490 },
  ] },
  { layout: "colecoes", media: "moda", slug: "~colecoes", name: "Trama Solar", segment: "Coleção de verão", headline: "Vista os dias de sol", accent: "#783821", mode: "catalog", categories: [
    { name: "Blusas", products: ["Camisa Linho Areia", "Blusa Maré", "Camisa Brisa", "Blusa Aurora", "Camisa Solana"], options: ["P", "M", "G", "GG"], price: 11990 },
    { name: "Calças", products: ["Calça Reta Dunas", "Pantalona Orla", "Calça Alfaiataria Nativa", "Calça Costa", "Calça Linho Horizonte"], options: ["36", "38", "40", "42"], price: 15990 },
    { name: "Vestidos", products: ["Vestido Terracota", "Vestido Midi Pôr do Sol", "Vestido Jasmim", "Vestido Longo Caju", "Vestido Flor de Sal"], options: ["P", "M", "G", "GG"], price: 18990 },
    { name: "Bolsas", products: ["Bolsa Palha Orla", "Bolsa Tiracolo Alba", "Bolsa Trama", "Bolsa Praia Sombra", "Bolsa Mini Castanha"], options: ["Padrão"], price: 8990 },
  ] },

];

const demoDescriptions: Record<LayoutId, string[]> = {
  "premium-cosmeticos": [],
  "premium-perfumaria": [],
  "premium-showroom": [],
  "premium-masculino": [],
  vitrine2: Array(4).fill("Escolha a numeração desejada."),
  classico: ["Peças para servir e arrumar a mesa no dia a dia.", "Objetos para organizar a mesa de trabalho.", "Acessórios para levar na bolsa, na mochila ou no carro.", "Itens para presentear e decorar a casa."],
  colecoes: ["Use com alfaiataria ou jeans. Compare os tamanhos disponíveis antes de escolher.", "Combine com as blusas da coleção. Confira a numeração disponível.", "Combine com sandália baixa durante o dia ou acessórios para sair à noite.", "Combine com peças claras e texturas naturais da coleção."],
};

export function getStoreDemo(slug: string): Catalog | undefined {
  if(slug==="~premium-cosmeticos")return beautyDemo("cosmeticos");
  if(slug==="~premium-perfumaria")return beautyDemo("perfumaria");
  if(slug==="~futebol")return footballDemo();
  if(slug==="~premium-showroom")return premiumShowroomDemo();
  if(slug==="~premium-masculino")return premiumMenswearDemo();
  const demo = storeDemos.find(item => item.slug === slug);
  if (!demo) return;
  const base = `/store-demos/${demo.media}`;
  const categories = demo.categories.map((category, group) => category.products.map((name, index) => {
    const id = `${demo.layout}-${group + 1}-${index + 1}`;
    const price = category.price + index * 1000;
    return {
      id, name, category: category.name,
      description: demoDescriptions[demo.layout][group],
      price_cents: price, sale_price_cents: index % 2 === 0 ? price - 1500 : null,
      photos: [`${base}-${group + 1}-${index + 1}.webp`],
      variants: category.options.map((label, i) => ({ id: `${id}-${i + 1}`, label, stock: 5 + i, price_cents: null })),
    };
  }));
  return {
    id: "demo", slug: demo.slug, sales_mode: demo.mode,
    theme: { ...defaultTheme, layoutId: demo.layout, settings: { ...(demo.layout==="vitrine2"?{announcement:"Conheça os lançamentos da semana",footer:{style:"dark" as const,shipping:"Confira as opções de entrega no fechamento do pedido.",measures:"Selecione o produto e consulte as numerações disponíveis."}}:{}), pixPercent: 5, installments: 3 }, name: demo.name, segment: demo.segment, font: demo.layout === "colecoes" ? "editorial" : "moderno", headline: demo.headline, accent: demo.accent, banner: `${base}-retail-banner.svg` },
    products: categories[0].flatMap((_, index) => categories.map(category => category[index])),
  };
}
