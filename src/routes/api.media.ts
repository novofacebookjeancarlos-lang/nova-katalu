import { AwsClient } from "aws4fetch";
import { createFileRoute } from "@tanstack/react-router";
import { publicDb } from "../lib/supabase";
import { imageExtension, maxImageBytes } from "../lib/image-types";

const fail = (status: number, message: string) => Response.json({ message }, { status });

export const Route = createFileRoute("/api/media")({
  server: { handlers: { POST: async ({ request }) => {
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

    const { R2_ACCOUNT_ID, R2_BUCKET_NAME, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_PUBLIC_URL } = process.env;
    const base = R2_PUBLIC_URL?.replace(/\/+$/, "");
    if (!R2_ACCOUNT_ID || !R2_BUCKET_NAME || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY || !base?.startsWith("https://")) {
      return fail(503, "Armazenamento de imagens indisponível.");
    }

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

    const key = `vitrina-media/${shop}/${area}/${crypto.randomUUID()}.${extension}`;
    try {
      const client = new AwsClient({
        accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY, service: "s3", region: "auto",
      });
      const endpoint = `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${encodeURIComponent(R2_BUCKET_NAME)}/${key}`;
      const result = await client.fetch(endpoint, {
        method: "PUT",
        body: bytes.buffer.slice(0, length),
        headers: { "Content-Type": type, "Cache-Control": "public, max-age=31536000, immutable" },
      });
      if (!result.ok) return fail(502, "Falha ao gravar imagem. Tente novamente.");
    } catch {
      return fail(502, "Falha ao gravar imagem. Tente novamente.");
    }
    return Response.json({ url: `${base}/${key}` });
  } } },
});
