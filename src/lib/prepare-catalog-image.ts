export type CatalogImageKind = "product" | "logo" | "banner";
/** Keep animation/unknown PNGs untouched. acTL must precede the first IDAT. */
export function staticPngHeader(bytes: Uint8Array): boolean {
  if (bytes.length < 8 || bytes[0] !== 137 || bytes[1] !== 80) return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let offset = 8; offset + 12 <= bytes.length;) {
    const length = view.getUint32(offset);
    const type = String.fromCharCode(...bytes.slice(offset + 4, offset + 8));
    if (type === "acTL") return false;
    if (type === "IDAT") return true;
    if (length > bytes.length - offset - 12) return false;
    offset += length + 12;
  }
  return false;
}
export function fittedSize(width: number, height: number, maximum: number) {
  const ratio = Math.min(1, maximum / Math.max(width, height));
  return {width:Math.max(1,Math.round(width*ratio)),height:Math.max(1,Math.round(height*ratio))};
}
/** Browser-only preparation of new uploads. Never rewrites existing R2 objects.
 * Preserve originals on unsupported codecs, animation, errors or no byte savings.
 */
export async function prepareCatalogImage(file: File, kind: CatalogImageKind): Promise<File> {
  if (typeof document === "undefined" || typeof createImageBitmap !== "function" ||
      !["image/jpeg","image/png"].includes(file.type) || file.size > 25*1024*1024) return file;
  let bitmap: ImageBitmap | undefined;
  try {
    if (file.type === "image/png" &&
        !staticPngHeader(new Uint8Array(await file.slice(0,1024*1024).arrayBuffer()))) return file;
    bitmap = await createImageBitmap(file);
    if (bitmap.width * bitmap.height > 40_000_000) return file;
    const maximum = kind === "logo" ? 768 : kind === "banner" ? 2400 : 1800;
    const size = fittedSize(bitmap.width, bitmap.height, maximum);
    if (file.size < 100*1024 && size.width === bitmap.width && size.height === bitmap.height) return file;
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext("2d");
    if (!context) return file;
    context.drawImage(bitmap,0,0,size.width,size.height);
    const blob = await new Promise<Blob|null>(resolve => canvas.toBlob(resolve,"image/webp",.84));
    if (!blob || blob.type !== "image/webp" || blob.size >= file.size) return file;
    return new File([blob],file.name.replace(/\.[^.]+$/,"")+".webp",{
      type:"image/webp",lastModified:file.lastModified,
    });
  } catch { return file; }
  finally { bitmap?.close(); }
}
