import { adminDb } from "../../lib/asaas.server";
import { mediaStore } from "../../lib/r2.server";
import { publicDb } from "../../lib/supabase";
import { imageExtension, matchesImageSignature, maxImageBytes } from "../../lib/image-types";

const fail = (status:number,message:string) => Response.json({message},{status});

/** Validate a public media key and stream only approved image types from R2. */
export async function getMedia(request:Request):Promise<Response> {
      const key = new URL(request.url).searchParams.get("key") ?? "";
      const uuid = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
      if (!new RegExp(`^vitrina-media/${uuid}/(?:product|logo)/${uuid}\\.(?:jpg|png|webp|avif)$`, "i").test(key)) return fail(404, "Imagem não encontrada.");
      const object = mediaStore();
      if (!object) return fail(503, "Armazenamento de imagens indisponível.");
      try {
        const result = await object(key);
        if (result.status === 404) return fail(404, "Imagem não encontrada.");
        const type = result.headers.get("content-type") ?? "";
        if (!result.ok || !imageExtension(type)) return fail(502, "Imagem indisponível.");
        return new Response(result.body, { headers: {
          "Content-Type": type, "X-Content-Type-Options": "nosniff",
          "Cache-Control": "public, max-age=31536000, immutable",
        } });
      } catch {
        return fail(502, "Imagem indisponível.");
      }
}

/** Authenticate the tenant and enforce upload size/signature before reserving quota. */
export async function postMedia(request:Request):Promise<Response> {
    const token = request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];
    const db = publicDb(token);
    if (!token || !db) return fail(401, "Entre para enviar imagens.");

    const shop = request.headers.get("x-shop") ?? "";
    const area = request.headers.get("x-media-area");
    const type = request.headers.get("content-type") ?? "";
    const extension = imageExtension(type);
    const size = Number(request.headers.get("content-length"));
    if (!/^[0-9a-f-]{36}$/i.test(shop) || (area !== "logo" && area !== "product") ||
        !extension || size > maxImageBytes || !request.body) {
      return fail(400, "Use JPG, PNG, WebP ou AVIF de até 5 MB.");
    }

    const { data: { user } } = await db.auth.getUser(token);
    if (!user) return fail(401, "Entre para enviar imagens.");
    const { data: owns } = await db.rpc("owns_store", { store: shop });
    if (!owns) return fail(403, "Loja indisponível.");

    const object = mediaStore();
    if (!object) return fail(503, "Armazenamento de imagens indisponível.");

    const bytes = new Uint8Array(maxImageBytes);
    let length = 0;
    const reader = request.body.getReader();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (length + value.length > maxImageBytes) {
        await reader.cancel();
        return fail(413, "A imagem excede 5 MB.");
      }
      bytes.set(value, length);
      length += value.length;
    }
    if (!length) return fail(400, "Imagem vazia.");
    if (!matchesImageSignature(type, bytes.subarray(0,length))) return fail(415, "Conteúdo inválido para o formato de imagem.");

    const key = `vitrina-media/${shop}/${area}/${crypto.randomUUID()}.${extension}`;
    try {
      const { data: accepted, error } = await adminDb().rpc("reserve_media_upload", { shop, bytes: length });
      if (error) return fail(503, "Não foi possível verificar o limite de envio.");
      if (accepted !== true) return fail(429, "Limite de envio de imagens da loja atingido. Tente novamente mais tarde.");
      const result = await object(key, {
        method: "PUT",
        body: bytes.buffer.slice(0, length),
        headers: { "Content-Type": type, "Cache-Control": "public, max-age=31536000, immutable" },
      });
      if (!result.ok) return fail(502, "Falha ao gravar imagem. Tente novamente.");
    } catch {
      return fail(502, "Falha ao gravar imagem. Tente novamente.");
    }
    const url = new URL("/api/media", request.url);
    url.searchParams.set("key", key);
    return Response.json({ url: url.href });
}
