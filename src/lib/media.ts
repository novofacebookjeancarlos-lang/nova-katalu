import { apiError, UserError } from "./user-errors";
import type { SupabaseClient } from "@supabase/supabase-js";
import { imageExtension, maxImageBytes } from "./image-types";

export async function uploadImage(db: SupabaseClient, shop: string, area: "logo" | "product", image: File) {
  if (!imageExtension(image.type) || image.size === 0 || image.size > maxImageBytes) {
    throw new UserError("Use uma imagem JPG, PNG, WebP ou AVIF de até 5 MB.");
  }
  const { data: { session } } = await db.auth.getSession();
  if (!session) throw new UserError("Entre na sua conta para enviar imagens.");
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
  const data = await response.json().catch(() => null);
  const fallback = "Não foi possível enviar a imagem. Tente novamente.";
  if (!response.ok) throw apiError(response.status, data?.message, {
    "A imagem excede 5 MB.": "Escolha uma imagem de até 5 MB.",
    "Use JPG, PNG, WebP ou AVIF de até 5 MB.": "Use uma imagem JPG, PNG, WebP ou AVIF de até 5 MB.",
    "Imagem vazia.": "O arquivo está vazio. Selecione outra imagem.",
    "Conteúdo inválido para o formato de imagem.": "A imagem parece danificada ou tem um formato diferente da extensão. Salve a imagem novamente e tente enviar.",
    "Loja indisponível.": "Sua conta não pode enviar imagens para esta loja.",
  }, fallback);
  if (typeof data?.url !== "string" || !data.url) throw new UserError(fallback);
  return data.url;
}
