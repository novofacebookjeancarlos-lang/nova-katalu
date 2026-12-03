import { maxVideoSeconds, uploadLifetimeMs, playbackLifetimeSeconds } from "./video-policy.ts";

type Options = { enabled: boolean; accountId: string; token: string; fetcher?: typeof fetch };
type Metadata = { uid?: unknown; creator?: unknown; duration?: unknown; readyToStream?: unknown;
  requireSignedURLs?: unknown; status?: { state?: unknown }; meta?: Record<string, unknown> };
const validUid = (value: unknown): value is string => typeof value === "string" && /^[a-f0-9]{32}$/i.test(value);
const validUuid = (value: string) => /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value);

/** Server-only transport. Caller must authenticate, reserve in DB and bind tenant/UID first. */
export function createStreamClient(options: Options) {
  const { enabled, accountId, token, fetcher = fetch } = options;
  const base = "https://api.cloudflare.com/client/v4/accounts/" + accountId + "/stream";
  async function request(path: string, method: string, body?: object) {
    if (!enabled || !validUid(accountId) || !token) throw new Error("Stream indisponível.");
    const response = await fetcher(base + path, {
      method, headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined, redirect: "error", signal: AbortSignal.timeout(15000),
    });
    if (method === "DELETE" && response.status === 204) return null;
    if (!response.ok) throw new Error("Stream: operação não confirmada.");
    const envelope = await response.json() as { success?: boolean; result?: unknown };
    if (envelope.success !== true) throw new Error("Stream: operação não confirmada.");
    return envelope.result;
  }
  function videoPath(uid: string) {
    if (!validUid(uid)) throw new Error("Vídeo inválido.");
    return "/" + uid;
  }
  return {
    async directUpload(reservationId: string, storeId: string, now = Date.now()) {
      if (!validUuid(reservationId) || !validUuid(storeId) || !Number.isFinite(now)) throw new Error("Reserva inválida.");
      const expiresAt = new Date(now + uploadLifetimeMs).toISOString();
      // Do not retry a failed POST: caller retains the reservation for remote reconciliation.
      const raw = await request("/direct_upload","POST",{
        creator: storeId, meta: { reservationId }, expiry: expiresAt,
        maxDurationSeconds: maxVideoSeconds, requireSignedURLs: true,
      }) as { uid?: unknown; uploadURL?: unknown } | null;
      if (!raw || !validUid(raw.uid) || typeof raw.uploadURL !== "string") throw new Error("Reserva em conciliação.");
      const url = new URL(raw.uploadURL);
      if (url.protocol !== "https:" || url.hostname !== "upload.videodelivery.net" || url.username || url.password || url.port)
        throw new Error("URL de upload inválida.");
      return { uid: raw.uid, uploadUrl: url.href, expiresAt };
    },
    async inspect(uid: string, storeId: string, reservationId: string) {
      const raw = await request(videoPath(uid),"GET") as Metadata | null;
      if (!raw || raw.uid !== uid || raw.creator !== storeId || raw.meta?.reservationId !== reservationId)
        throw new Error("Vínculo do vídeo não confirmado.");
      if (raw.requireSignedURLs !== true || raw.status?.state === "error" ||
          (typeof raw.duration === "number" && raw.duration > maxVideoSeconds))
        return { status: "rejected" as const };
      if (raw.readyToStream !== true || raw.status?.state !== "ready") return { status: "processing" as const };
      if (typeof raw.duration !== "number" || !Number.isFinite(raw.duration) ||
          raw.duration <= 0 || raw.duration > maxVideoSeconds) return { status: "rejected" as const };
      return { status: "ready" as const, duration: raw.duration };
    },
    async sign(uid: string, expiresAt: number, nowSeconds: number) {
      if (!Number.isSafeInteger(expiresAt) || !Number.isSafeInteger(nowSeconds) ||
          expiresAt <= nowSeconds || expiresAt > nowSeconds + playbackLifetimeSeconds)
        throw new Error("Validade do vídeo inválida.");
      const result = await request(videoPath(uid)+"/token","POST",{ exp: expiresAt, downloadable: false }) as { token?: unknown } | null;
      if (!result || typeof result.token !== "string" || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(result.token))
        throw new Error("Token indisponível.");
      return result.token;
    },
    async remove(uid: string) {
      // Return only on confirmed success; timeout/404 remains for reconciliation.
      await request(videoPath(uid),"DELETE");
    },
  };
}
