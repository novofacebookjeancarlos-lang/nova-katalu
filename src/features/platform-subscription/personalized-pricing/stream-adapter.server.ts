import { pricingConfig } from "./pricing.config.ts";

type Json = Record<string, unknown>;
type StreamConfig = { accountId: string; token: string; enabled: boolean };
type Fetcher = typeof fetch;
const idPattern = /^[a-f0-9]{32}$/i;
const uuidPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const asObject = (v: unknown): Json => {
  if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error("Resposta Stream inválida.");
  return v as Json;
};
function requireId(id: string) {
  if (!idPattern.test(id)) throw new Error("Identificador de vídeo inválido.");
  return id;
}
function uploadURL(value: unknown) {
  if (typeof value !== "string") throw new Error("URL de upload inválida.");
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password ||
      !(url.hostname === "upload.videodelivery.net" || url.hostname.endsWith(".cloudflarestream.com")))
    throw new Error("URL de upload inválida.");
  return value;
}

export function validateVideoDuration(seconds: unknown): number {
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds <= 0 ||
      seconds > pricingConfig.video.maxDurationSeconds) throw new Error("O vídeo deve ter até 10 segundos.");
  return seconds;
}

export function videoViewEstimate(deliveredSeconds: number): number {
  if (!Number.isSafeInteger(deliveredSeconds) || deliveredSeconds < 0) throw new Error("Métrica inválida.");
  const segment = pricingConfig.video.streamCosts.segmentSeconds;
  const secondsPerView = Math.ceil(pricingConfig.video.maxDurationSeconds / segment) * segment;
  return Math.ceil(deliveredSeconds / secondsPerView);
}

/** Official data supersedes estimates only for the reconciled interval.
 * Caller must pass the unreconciled tail (never the entire estimated cycle). */
export function viewQuota(officialSeconds: number, unreconciledViews: number, limit: number) {
  if (!Number.isSafeInteger(unreconciledViews) || unreconciledViews < 0 ||
      !Number.isSafeInteger(limit) || limit <= 0) throw new Error("Franquia inválida.");
  const used = videoViewEstimate(officialSeconds) + unreconciledViews;
  return { used, remaining: Math.max(0,limit-used), coverOnly: used>=limit,
    warning: used*100>=limit*pricingConfig.usageWarningPercent };
}

/** Server-only transport. No route exposes this adapter until authorization,
 * reservation, paid coverage and persisted ownership are wired. */
export function createStreamAdapter(config: StreamConfig, request: Fetcher = fetch) {
  function guard() {
    if (!config.enabled || !idPattern.test(config.accountId) || !config.token)
      throw new Error("Stream indisponível neste ambiente.");
  }
  async function call(path: string, method: string, body?: object, extraHeaders?: Record<string,string>): Promise<Json> {
    guard();
    const response = await request("https://api.cloudflare.com/client/v4/accounts/"+config.accountId+"/stream"+path,{
      method, headers: { Authorization: "Bearer "+config.token, "Content-Type": "application/json", ...extraHeaders },
      redirect: "error", signal:AbortSignal.timeout(15000), ...(body ? {body:JSON.stringify(body)} : {}),
    });
    if (!response.ok) throw new Error("Não foi possível confirmar a operação no Stream.");
    const envelope=asObject(await response.json());
    if (envelope.success!==true) throw new Error("Operação Stream inconclusiva.");
    return asObject(envelope.result);
  }
  return {
    async reserveUpload(storeId: string, reservationId: string, seconds: number, now: number) {
      guard();
      if (!uuidPattern.test(storeId) || !uuidPattern.test(reservationId) || !Number.isFinite(now))
        throw new Error("Reserva inválida.");
      validateVideoDuration(seconds);
      const expiry = new Date(now+30*60_000).toISOString();
      const result=await call("/direct_upload","POST",{
        maxDurationSeconds: pricingConfig.video.maxDurationSeconds, requireSignedURLs:true,
        expiry, meta:{reservationId},
      },{"Upload-Creator":storeId});
      if(typeof result.uid!=="string")throw new Error("Reserva Stream inconclusiva.");
      return {uid:requireId(result.uid),uploadURL:uploadURL(result.uploadURL),expiry};
    },
    async inspect(uid: string, storeId: string, reservationId: string) {
      guard();
      const data=await call("/"+requireId(uid),"GET");
      if(data.uid!==uid || data.creator!==storeId || asObject(data.meta).reservationId!==reservationId)
        throw new Error("Vídeo não pertence à reserva.");
      if(data.requireSignedURLs!==true)throw new Error("Vídeo sem proteção de acesso.");
      const status=asObject(data.status).state;
      if(status==="error")return {status:"rejected" as const};
      if(status!=="ready" || data.readyToStream!==true)return {status:"processing" as const};
      try{return {status:"ready" as const,duration:validateVideoDuration(data.duration)};}
      catch{return {status:"rejected" as const};}
    },
    async playbackToken(uid: string, now: number, allowedUntil: number) {
      guard();
      if(!Number.isFinite(now) || !Number.isFinite(allowedUntil))throw new Error("Vigência inválida.");
      const expires=Math.floor(Math.min(now+60_000,allowedUntil)/1000);
      if(expires<=Math.floor(now/1000))throw new Error("Franquia indisponível.");
      const result=await call("/"+requireId(uid)+"/token","POST",{exp:expires,downloadable:false});
      if(typeof result.token!=="string" || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(result.token))
        throw new Error("Token Stream inválido.");
      return {token:result.token,expires};
    },
    async deleteVideo(uid: string) {
      guard();
      const response=await request("https://api.cloudflare.com/client/v4/accounts/"+config.accountId+"/stream/"+requireId(uid),{
        method:"DELETE",signal:AbortSignal.timeout(15000),headers:{Authorization:"Bearer "+config.token},redirect:"error",
      });
      // Do not release a paid slot on ambiguous 404 or failed network request.
      if(response.status===204)return;
      if(!response.ok || asObject(await response.json()).success!==true)
        throw new Error("Exclusão não confirmada no Stream.");
    },
  };
}
