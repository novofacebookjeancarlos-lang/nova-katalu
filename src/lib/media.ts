import type { SupabaseClient } from "@supabase/supabase-js";
import { imageExtension, maxImageBytes } from "./image-types";

export async function uploadImage(db: SupabaseClient, shop: string, area: "logo" | "product", image: File) {
  if (!imageExtension(image.type) || image.size === 0 || image.size > maxImageBytes) {
    throw new Error("Use uma imagem JPG, PNG, WebP ou AVIF de até 5 MB.");
  }
  const { data: { session } } = await db.auth.getSession();
  if (!session) throw new Error("Entre para enviar imagens.");
  const response = await fetch("/api/media", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${session.access_token}`,
      "Content-Type": image.type,
      "X-Shop": shop,
      "X-Media-Area": area,
    },
    body: image,
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message ?? "Falha no envio.");
  return data.url as string;
}
