import { publicDb } from "../supabase";
import { createJob, changeJob, loadJob, originalKey, settleJob, maxImportBytes, expiredMessage, type ImportBucket } from "./temporary";
const fail = (status: number, message: string) => Response.json({ message }, { status, headers: { "Cache-Control": "no-store" } });
const ok = (data: object) => Response.json(data, { headers: { "Cache-Control": "no-store" } });
const unavailable = "Não foi possível acessar os arquivos temporários. Tente novamente.";
const invalid = "Não foi possível importar o arquivo. Confira os dados e tente novamente.";
async function boundedBody(request: Request) {
  if (!request.body) return null;
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > maxImportBytes) { await reader.cancel(); return null; }
    chunks.push(value);
  }
  if (!size) return null;
  const result = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { result.set(chunk, offset); offset += chunk.length; }
  return result.buffer;
}
export async function importRequest(request: Request, bucket: ImportBucket | undefined) {
  const token = request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];
  const db = publicDb(token);
  if (!db || !token) return fail(401, "Entre para importar seu catálogo.");
  const shop = request.headers.get("x-shop") ?? "";
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(shop)) return fail(400, invalid);
  const { data: { user } } = await db.auth.getUser(token);
  if (!user) return fail(401, "Entre para importar seu catálogo.");
  const { data: owns, error: permissionError } = await db.rpc("owns_store", { store: shop });
  if (permissionError || !owns) return fail(403, "Loja indisponível.");
  if (!bucket) return fail(503, unavailable);
  const action = request.headers.get("x-import-action");
  try {
    if (action === "stage") {
      const current = await createJob(bucket, shop, user.id);
      try {
        const body = await boundedBody(request);
        if (!body) { await settleJob(bucket, current, "failed", 0, "Arquivo vazio ou acima de 25 MB."); return fail(413, "Use um arquivo de até 25 MB."); }
        if (Date.now() >= current.job.expiresAt) { await settleJob(bucket, current, "expired", 0, expiredMessage); return fail(410, expiredMessage); }
        const digest = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", body)), b => b.toString(16).padStart(2,"0")).join("");
        const stored = await bucket.put(originalKey(current.job.id), body, { onlyIf: { etagDoesNotMatch: "*" } });
        if (!stored) throw new Error("Não foi possível gravar o original.");
        const ready = await changeJob(bucket, current, { status: "ready", digest });
        if (!ready) { await bucket.delete(originalKey(current.job.id)); return fail(410, expiredMessage); }
        return ok({ id: ready.job.id, expiresAt: ready.job.expiresAt, digest });
      } catch {
        await settleJob(bucket, current, "failed", 0, "Falha no envio do arquivo.").catch(() => false);
        return fail(503, unavailable);
      }
    }
    const current = await loadJob(bucket, request.headers.get("x-import-id") ?? "");
    if (!current || current.job.shop !== shop || current.job.actor !== user.id) return fail(410, expiredMessage);
    if (action === "cancel" || action === "fail") {
      if (current.job.status !== "ready" && current.job.status !== "uploading") return fail(409, invalid);
      const success = await settleJob(bucket, current, action === "cancel" ? "cancelled" : "failed", 0, action === "fail" ? "Falha na preparação do catálogo." : undefined);
      return success ? ok({ closed: true }) : fail(409, invalid);
    }
    if (action !== "commit" || current.job.status !== "ready") return fail(409, invalid);
    if (Date.now() >= current.job.expiresAt) { await settleJob(bucket, current, "expired", 0, expiredMessage); return fail(410, expiredMessage); }
    const bytes = await boundedBody(request);
    if (!bytes) return fail(413, invalid);
    const payload = JSON.parse(new TextDecoder().decode(bytes));
    if (payload.backup_digest !== current.job.digest || !Array.isArray(payload.products) || payload.products.length < 1 || payload.products.length > 100) return fail(400, invalid);
    // All non-empty image URLs must target the permanent media namespace of this shop.
    const validPhoto = (photo: unknown) => {
      if (typeof photo !== "string") return false;
      try {
        const url = new URL(photo);
        const key = url.searchParams.get("key") ?? "";
        return url.origin === new URL(request.url).origin && url.pathname === "/api/media" &&
          new RegExp("^vitrina-media/" + shop + "/product/[0-9a-f-]{36}\\.(jpg|png|webp|avif)$","i").test(key);
      } catch { return false; }
    };
    if (!Array.isArray(payload.category_photos) || !payload.category_photos.every((p: {photo: unknown}) => p && validPhoto(p.photo)) ||
      !payload.products.every((p: {photos: unknown[]; variants: {photo: unknown}[]}) => p && Array.isArray(p.photos) && p.photos.every(validPhoto) &&
      Array.isArray(p.variants) && p.variants.every(v => v && (v.photo === null || validPhoto(v.photo))))) return fail(400, invalid);
    if (Date.now() >= current.job.expiresAt) { await settleJob(bucket, current, "expired", 0, expiredMessage); return fail(410, expiredMessage); }
    const claimed = await changeJob(bucket, current, { status: "committing" });
    if (!claimed) return fail(410, expiredMessage);
    // Once claimed, the transaction only consumes permanent URLs and normalized data.
    // The original is no longer required, even if the transaction response is delayed.
    try {
      const { data, error } = await db.rpc("import_catalog_backup_with_category_images", {
        shop, backup_digest: current.job.digest, category_names: payload.category_names,
        category_photos: payload.category_photos, products: payload.products,
      });
      if (error) {
        await settleJob(bucket, claimed, "uncertain", 0, "Não foi possível confirmar a gravação. Confira os produtos antes de reenviar.");
        return fail(502, "Não foi possível confirmar a gravação. Confira os produtos antes de reenviar.");
      }
      await settleJob(bucket, claimed, "success", data ? payload.products.length : 0);
      return ok({ imported: Boolean(data) });
    } catch {
      await settleJob(bucket, claimed, "uncertain", 0, "Não foi possível confirmar a gravação. Confira os produtos antes de reenviar.");
      return fail(502, "Não foi possível confirmar a gravação. Confira os produtos antes de reenviar.");
    }
  } catch { return fail(503, unavailable); }
}
