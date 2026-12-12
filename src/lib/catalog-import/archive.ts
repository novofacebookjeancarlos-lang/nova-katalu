import { UserError } from "../user-errors.ts";
import { Unzip, UnzipInflate } from "fflate";
import { maxImageBytes, matchesImageSignature } from "../image-types.ts";
import { parseManifest } from "./manifest.ts";

export const maxArchiveBytes = 150 * 1024 * 1024;
// Prevent decompression bombs while accommodating a full 150 MB photo ZIP.
export const maxExpandedBytes = 360 * 1024 * 1024;
export const maxArchiveFileCount = 6200;
const manifests = ["catalogo.json", "catalog.json"];
const mimeTypes = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", avif: "image/avif" };

const normalizedPath = (path: string) => {
  const normalized = path.replaceAll("\\", "/").replace(/^\.\//, "");
  if (normalized.startsWith("/") || /^[a-z]:/i.test(normalized) || normalized.includes("\0") ||
      normalized.split("/").some(part => part === ".." || part === ".")) {
    throw new UserError("O ZIP contém um nome ou caminho de arquivo inválido. Gere o backup novamente.");
  }
  return normalized;
};

export async function readBackup(file: File) {
  if (!file.size || file.size > maxArchiveBytes) throw new UserError("Use um backup de até 150 MB.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const entries = new Map<string, Uint8Array>();
  if (/\.zip$/i.test(file.name)) {
    const paths = new Set<string>();
    let expanded = 0;
    let count = 0;
    const unzip = new Unzip(entry => {
      if (++count > maxArchiveFileCount) throw new UserError("O ZIP contém mais de 6.200 arquivos.");
      const path = normalizedPath(entry.name);
      const extension = path.split(".").at(-1)?.toLowerCase() ?? "";
      if (!manifests.includes(path.split("/").at(-1) ?? "") && !Object.hasOwn(mimeTypes, extension)) return;
      if (paths.has(path)) throw new UserError("O ZIP contém nomes de arquivo repetidos.");
      paths.add(path);
      let size = 0;
      const chunks: Uint8Array[] = [];
      entry.ondata = (error, data, final) => {
        if (error) throw error;
        size += data.length;
        expanded += data.length;
        if (size > maxImageBytes || expanded > maxExpandedBytes) throw new UserError("O conteúdo extraído ultrapassa o limite do importador.");
        chunks.push(data);
        if (final) {
          const output = new Uint8Array(size);
          let offset = 0;
          for (const chunk of chunks) { output.set(chunk, offset); offset += chunk.length; }
          entries.set(path, output);
        }
      };
      entry.start();
    });
    unzip.register(UnzipInflate);
    for (let i = 0; i < bytes.length; i += 8192) unzip.push(bytes.subarray(i, i + 8192), i + 8192 >= bytes.length);
  } else if (/\.json$/i.test(file.name) && file.size <= maxImageBytes) {
    entries.set("catalogo.json", bytes);
  }
  const catalogs = [...entries].filter(([path]) => manifests.includes(path.split("/").at(-1) ?? ""));
  if (catalogs.length !== 1) throw new UserError("O backup precisa conter um único catalogo.json.");
  const manifest = parseManifest(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(catalogs[0][1])));
  const photos = new Map<string, File>();
  const references = [...manifest.categoryPhotos.map(category => category.photo), ...manifest.products.flatMap(product => [...product.photos, ...product.variants.map(variant => variant.photo).filter(Boolean)])];
  for (const reference of new Set(references)) {
    const path = normalizedPath(reference);
    const matches = entries.has(path) ? [path] : [...entries.keys()].filter(name => name.endsWith(`/${path}`));
    const extension = path.split(".").at(-1)?.toLowerCase() as keyof typeof mimeTypes;
    const data = entries.get(matches[0]);
    if (matches.length !== 1 || !data?.length || !Object.hasOwn(mimeTypes, extension)) {
      throw new UserError(`O ZIP não contém uma única foto correspondente a ${reference}`);
    }
    if (!matchesImageSignature(mimeTypes[extension], data)) throw new UserError(`Confira o formato da foto ${reference}`);
    photos.set(reference, new File([new Uint8Array(data)], path.split("/").at(-1) ?? "foto", { type: mimeTypes[extension] }));
  }
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return { ...manifest, photos, digest: Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("") };
}
