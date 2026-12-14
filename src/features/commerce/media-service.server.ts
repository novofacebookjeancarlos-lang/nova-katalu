import { adminDb } from "../../lib/admin-db.server";
import { mediaStore } from "../../lib/r2.server";
import { publicDb } from "../../lib/supabase";
import { imageExtension, matchesImageSignature, maxImageBytes } from "../../lib/image-types";

import { mediaResponseHeaders, publicMediaResponseHeaders } from "../security-foundation/media-cache-policy";
import {discardUnpublishedUpload} from "./media-cleanup.server.ts";
import { parseMediaReference } from "../security-foundation/media-read-policy";
import {verifyMerchantIdentity,verifyMerchantOwner} from "../security-foundation/merchant-owner-session.server";
import {checkCommercialOperation} from "./operational-authority.server.ts";

async function verifyMediaOwner(token:string,shop:string):Promise<boolean>{
 const db=adminDb();
 const identity=await verifyMerchantIdentity(db,token);
 return !!identity&&await verifyMerchantOwner(db,publicDb(token),shop,identity);
}



const fail = (status:number,message:string) => Response.json({message},{status,headers:mediaResponseHeaders()});
function mediaReadFailure(category:"invalid_key"|"reference_denied"|"reference_error"|"storage_configuration"|"object_missing"|"object_response"|"storage_transport",status:number,message:string){
 console.warn(JSON.stringify({event:"media_read",category,httpStatus:status}));
 return fail(status,message);
}

/** Cloudflare's per-colo cache. Absent in dev/tests, where every read simply goes to R2. */
function edgeCache():Cache|undefined{
 try{return typeof caches!=="undefined"?(caches as unknown as {default?:Cache}).default:undefined;}catch{return undefined;}
}
/** Cache key is the canonical media URL only: never the Authorization header or other query params. */
function edgeCacheKey(request:Request,key:string):Request{
 const url=new URL(request.url);
 return new Request(url.origin+"/api/media?"+new URLSearchParams({key}).toString(),{method:"GET"});
}

/** Validate a public media key and stream only approved image types from R2. */
export async function getMedia(request:Request):Promise<Response> {
      const key = new URL(request.url).searchParams.get("key") ?? "";
      const reference=parseMediaReference(key);
      if(!reference)return mediaReadFailure("invalid_key",404,"Imagem não encontrada.");
      // Only anonymous reads use edge entries authorized for public delivery within the last hour.
      const anonymous = !request.headers.has("authorization");
      const cache = anonymous ? edgeCache() : undefined;
      const cacheKey=cache?edgeCacheKey(request,key):undefined;
      if(cache&&cacheKey){
        const hit=await cache.match(cacheKey).catch(()=>undefined);
        if(hit?.ok&&imageExtension(hit.headers.get("content-type")??""))return new Response(hit.body,{
          headers:{...publicMediaResponseHeaders(hit.headers.get("content-type")??""),"X-Katalu-Media-Cache":"HIT"},
        });
      }
      const token=request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];
      try {
        // One SQL publication authority; private drafts still require a live owner session.
        const ownerRead=token?await verifyMediaOwner(token,reference.shop):false;
        if(!ownerRead){
          const {data,error}=await adminDb().rpc("public_media_reference_allowed",{p_store:reference.shop,p_key:reference.key});
          if(error)return mediaReadFailure("reference_error",503,"Não foi possível verificar a imagem.");
          if(data!==true)return mediaReadFailure("reference_denied",404,"Imagem não encontrada.");
        }
      }catch{return mediaReadFailure("reference_error",404,"Imagem não encontrada.");}
      const object = mediaStore();
      if (!object) return mediaReadFailure("storage_configuration",503,"Armazenamento de imagens indisponível.");
      try {
        const result = await object(key);
        if (result.status === 404) return mediaReadFailure("object_missing",404,"Imagem não encontrada.");
        const type = result.headers.get("content-type") ?? "";
        if (!result.ok || !imageExtension(type)) return mediaReadFailure("object_response",502,"Imagem indisponível.");
        // Requests carrying credentials always leave with private, no-store.
        if(!anonymous)return new Response(result.body,{headers:mediaResponseHeaders(type)});
        if(!cache||!cacheKey)return new Response(result.body,{headers:publicMediaResponseHeaders(type)});
        // Images are small (<= 5 MB cap on upload); buffer once so the same bytes can be cached and returned.
        const bytes=await result.arrayBuffer();
        await cache.put(cacheKey,new Response(bytes,{headers:publicMediaResponseHeaders(type,"edge")})).catch(()=>undefined);
        return new Response(bytes,{headers:{...publicMediaResponseHeaders(type),"X-Katalu-Media-Cache":"MISS"}});
      } catch {
        return mediaReadFailure("storage_transport",502,"Imagem indisponível.");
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

    try {
      if(!await verifyMediaOwner(token,shop))return fail(403,"Loja indisponível ou sessão encerrada.");
    }catch{return fail(503,"Não foi possível confirmar sua sessão.");}

    const commercial=await checkCommercialOperation(adminDb(),shop,"media.upload");
    if(commercial)return commercial;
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
    let uploadAttempted=false;
    try {
      const { data: accepted, error } = await adminDb().rpc("reserve_media_upload", { shop, bytes: length });
      if (error) return fail(503, "Não foi possível verificar o limite de envio.");
      if (accepted !== true) return fail(429, "Limite de envio de imagens da loja atingido. Tente novamente mais tarde.");
      uploadAttempted=true;
      const result = await object(key, {
        method: "PUT",
        body: bytes.buffer.slice(0, length),
        headers: mediaResponseHeaders(type),
      });
      if (!result.ok) {
        await discardUnpublishedUpload(object,key);
        return fail(502, "Falha ao gravar imagem. Tente novamente.");
      }
    } catch {
      if(uploadAttempted)await discardUnpublishedUpload(object,key);
      return fail(502, "Falha ao gravar imagem. Tente novamente.");
    }
    const url = new URL("/api/media", request.url);
    url.searchParams.set("key", key);
    return Response.json({ url: url.href },{headers:mediaResponseHeaders()});
}
