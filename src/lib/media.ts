import type { SupabaseClient } from "@supabase/supabase-js";

const extensions: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/avif": "avif",
};

export async function uploadImage(db: SupabaseClient, shop: string, area: "logo" | "product", image: File) {
  const extension = extensions[image.type];
  if (!extension || image.size === 0 || image.size > 5 * 1024 * 1024) {
    throw new Error("Use uma imagem JPG, PNG, WebP ou AVIF de até 5 MB.");
  }
  const bucket = db.storage.from("vitrina-media");
  const path = `${shop}/${area}/${crypto.randomUUID()}.${extension}`;
  const { error } = await bucket.upload(path,image,{ contentType:image.type, cacheControl:"3600", upsert:false });
  if (error) throw error;
  return bucket.getPublicUrl(path).data.publicUrl;
}
