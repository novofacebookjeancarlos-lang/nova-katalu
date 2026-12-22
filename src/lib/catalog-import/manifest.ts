import {validRailColorways} from "../rail-view-metadata.ts";
import {parseImportShipping,parseRailViews} from "./premium-fields.ts";
import { UserError } from "../user-errors.ts";
type Entry = Record<string, unknown>;
const record = (value: unknown): value is Entry => value !== null && typeof value === "object" && !Array.isArray(value);
const text = (value: unknown) => typeof value === "string" ? value.trim() : "";
const list = (value: unknown) => Array.isArray(value) ? value as unknown[] : [];
const image = (value: unknown) => typeof value === "string" ? value.trim() : text(record(value) ? value.path : "");
export const maxProductsPerBackup = 1000;
export const maxCategoriesPerBackup = 100;

function integer(value: unknown, label: string, scale = 1) {
  const raw = typeof value === "number" || (typeof value === "string" && value.trim()) ? Number(value) : NaN;
  const number = scale === 1 ? raw : Math.round(raw * scale);
  if (raw < 0) throw new UserError(`${label} inválido.`);
  if (!Number.isInteger(number) || number < 0 || number > 2147483647) throw new UserError(`${label} inválido.`);
  return number;
}

export function parseManifest(input: unknown) {
  if (!record(input) || input.version !== 1 || !Array.isArray(input.products)) {
    throw new UserError("Use um backup da Katálu que contenha a lista de produtos.");
  }
  if (!input.products.length || input.products.length > maxProductsPerBackup || list(input.categories).length > maxCategoriesPerBackup) {
    throw new UserError(`Selecione um backup de 1 a ${maxProductsPerBackup} produtos e até ${maxCategoriesPerBackup} categorias.`);
  }
  const categories = new Map<string, string>();
  const categoryPhotos = new Map<string, string>();
  for (const entry of list(input.categories)) {
    if (!record(entry) || !text(entry.external_id) || !text(entry.name) || text(entry.name).length > 100 ||
        categories.has(text(entry.external_id))) throw new UserError("Categoria inválida ou repetida no backup.");
    const name = text(entry.name);
    const photo = image(entry.image);
    if (entry.image != null && !photo) throw new UserError("Foto de categoria inválida.");
    if (photo && categoryPhotos.has(name) && categoryPhotos.get(name) !== photo) throw new UserError("Fotos conflitantes para a categoria " + name);
    if (photo) categoryPhotos.set(name, photo);
    categories.set(text(entry.external_id), name);
  }
  const products = list(input.products).map((item, index) => {
    if (!record(item)) throw new UserError(`Produto ${index + 1} inválido.`);
    const name = text(item.name);
    if (!name || name.length > 120) throw new UserError(`Produto ${index + 1} sem nome válido.`);
    const categoryId = text(item.category_external_id);
    const category = categories.get(categoryId);
    if (categoryId && !category) throw new UserError(`Categoria desconhecida em ${name}.`);
    const photos = list(item.images).map(image);
    if (photos.length > 100 || photos.some(photo => !photo)) throw new UserError(`Verifique as fotos de ${name} (até 100).`);
    const cover = Number(item.cover_index ?? 0);
    if (Number.isInteger(cover) && cover > 0 && cover < photos.length) photos.unshift(...photos.splice(cover, 1));
    const rows = list(item.variants);
    if (rows.length > 200) throw new UserError(`${name} tem mais de 200 variações.`);
    if (!rows.length && list(item.attributes).length) throw new UserError(`O backup de ${name} precisa incluir as combinações de variações.`);
    const variants = (rows.length ? rows : [{ stock: item.stock }]).map(row => {
      if (!record(row)) throw new UserError(`Variação inválida em ${name}.`);
      const attributes = record(row.combination)
        ? Object.fromEntries(Object.entries(row.combination).map(([key, value]) => [key, text(value)]))
        : {};
      const label = Object.values(attributes).join(" / ") || text(row.label) || "Padrão";
      if (label.length > 120 || text(row.sku).length > 120) throw new UserError(`Variação muito longa em ${name}.`);
      return {
        label, attributes, sku: text(row.sku), photo: image(row.image),
        stock: integer(row.stock ?? 0, `Estoque de ${name}`),
        price_cents: row.price == null || row.price === "" ? null : integer(row.price, `Preço de ${name}`, 100),
      };
    });
    if (text(item.sku).length > 120 || text(item.barcode).length > 120) throw new UserError(`Código muito longo em ${name}.`);
    const price = integer(item.price, `Preço de ${name}`, 100);
    const sale = item.sale_price == null || item.sale_price === "" ? null : integer(item.sale_price, `Promoção de ${name}`, 100);
    if (sale !== null && sale >= price) throw new UserError(`A promoção de ${name} deve ser menor que o preço normal.`);
    const railViews=parseRailViews(item.rail_views,photos,name);
    if(railViews&&!validRailColorways(railViews,variants))throw new UserError("Em "+name+", vincule cada cor à sua própria foto frontal em todas as variações.");
    const shipping=parseImportShipping(item.shipping,name);
    return {
      ...(railViews!==undefined?{rail_views:railViews}:{}),
      ...(shipping?{shipping}:{}),
      ...(item.cost!=null&&item.cost!==""?{cost_cents:integer(item.cost,`Custo de ${name}`,100)}:{}),
      sale_price_cents: sale, name, category, photos, variants, visible: item.status === undefined || item.status === "active" || item.status === true, description: text(item.description), sku: text(item.sku),
      barcode: text(item.barcode), price_cents: price,
    };
  });
  return { categories: [...new Set(categories.values())], categoryPhotos: [...categoryPhotos].map(([name, photo]) => ({ name, photo })), products };
}

