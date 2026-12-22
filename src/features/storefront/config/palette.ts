import type { CSSProperties } from "react";

export const paletteFields = [
  { key: "background", name: "Fundo", description: "Fundo da vitrine e das páginas de produto." },
  { key: "surface", name: "Cards e campos", description: "Cards de produtos, busca, filtros e painéis." },
  { key: "text", name: "Texto", description: "Títulos, descrições e preços." },
  { key: "primary", name: "Principal", description: "Botões de compra, links e opções selecionadas." },
  { key: "promotion", name: "Promoções", description: "Selos de desconto e preços promocionais." },
] as const;

export type PaletteField = typeof paletteFields[number]["key"];
export type StorePalette = Record<PaletteField, string>;
export const hexColor = /^#[0-9a-f]{6}$/i;

function preset(name: string, background: string, surface: string, text: string, primary: string, promotion: string) {
  return { name, colors: { background, surface, text, primary, promotion } };
}

export const storefrontPalettes = [
  preset("Branco e verde", "#f7f8fa", "#ffffff", "#171717", "#146c43", "#b42318"),
  preset("Azul atlântico", "#eef4fa", "#ffffff", "#172b42", "#185789", "#a6321e"),
  preset("Areia e terracota", "#f8f1e8", "#fffaf4", "#382721", "#914127", "#a32339"),
  preset("Oliva", "#f1f3e9", "#fafbf6", "#263021", "#45602c", "#9e3928"),
  preset("Rosa antigo", "#fbf1f4", "#fffafd", "#382431", "#913c64", "#a82539"),
  preset("Lavanda", "#f3effb", "#fdfaff", "#2b2340", "#643ba0", "#a12861"),
  preset("Dourado e carvão", "#f6f2e8", "#fffdf8", "#28251c", "#6e4e16", "#9b3822"),
  preset("Cinza e grafite", "#eff1f3", "#ffffff", "#20242a", "#394454", "#a62c3d"),
  preset("Verde oceano", "#edf6f4", "#fbfffe", "#15332e", "#12665b", "#a63d27"),
  preset("Vinho", "#f7edf1", "#fffaff", "#341c27", "#79254d", "#a22735"),
  preset("Noite", "#131722", "#212938", "#f6f7fc", "#83bdf8", "#ffabb2"),
  preset("Cacau", "#2b211d", "#3b2c26", "#fff6ed", "#e6af83", "#ffa892"),
];

export function parseStorePalette(value: unknown): StorePalette | undefined {
  if (!value || typeof value !== "object") return;
  const input = value as Record<string, unknown>;
  const entries = paletteFields.map(({ key }) => [key, input[key]] as const);
  if (!entries.every(([, color]) => typeof color === "string" && hexColor.test(color))) return;
  return Object.fromEntries(entries) as StorePalette;
}

function luminance(hex: string) {
  const components = hex.slice(1).match(/.{2}/g) ?? [];
  return components
    .map(part => parseInt(part, 16) / 255)
    .map(channel => channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4)
    .reduce((total, channel, i) => total + channel * [.2126, .7152, .0722][i], 0);
}

export function paletteContrast(first: string, second: string) {
  const a = luminance(first);
  const b = luminance(second);
  return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
}

function onColor(color: string, palette: StorePalette) {
  return [palette.text, palette.surface, "#ffffff", "#000000"].find(candidate => paletteContrast(color, candidate) >= 4.5);
}

export function storefrontPaletteStyle(value: unknown): CSSProperties | undefined {
  const palette = parseStorePalette(value);
  if (!palette) return;
  const highlight = (color: string) => paletteContrast(color, palette.surface) >= 4.5 ? color : palette.text;
  return {
    "--shop-background": palette.background,
    "--shop-surface": palette.surface,
    "--shop-text": palette.text,
    "--shop-on-background": onColor(palette.background, palette),
    "--shop-on-surface": onColor(palette.surface, palette),
    "--shop-primary": palette.primary,
    "--shop-on-primary": onColor(palette.primary, palette),
    "--shop-primary-text": highlight(palette.primary),
    "--shop-promotion": palette.promotion,
    "--shop-on-promotion": onColor(palette.promotion, palette),
    "--shop-promotion-text": highlight(palette.promotion),
  } as CSSProperties;
}
