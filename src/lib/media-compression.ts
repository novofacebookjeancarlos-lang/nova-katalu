/**
 * Redução opcional no navegador: nenhum serviço externo, sem alterar o
 * contrato de upload/URLs. Se o browser falhar, mantém o arquivo original.
 */
export async function compressCatalogImage(image: File): Promise<File> {
  if (typeof document === "undefined" || typeof createImageBitmap !== "function") return image;
  let bitmap: ImageBitmap | undefined;
  try {
    bitmap = await createImageBitmap(image, { imageOrientation: "from-image" });
    if (!bitmap.width || !bitmap.height) return image;
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) return image;
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/webp", 0.82));
    if (!blob || blob.type !== "image/webp" || blob.size === 0 || blob.size >= image.size) return image;
    const name = image.name.replace(/\.[^.]+$/, "") + ".webp";
    return new File([blob], name, { type: "image/webp", lastModified: image.lastModified });
  } catch {
    return image;
  } finally {
    bitmap?.close();
  }
}
