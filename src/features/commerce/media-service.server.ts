import { adminDb } from "../../lib/admin-db.server";
import { mediaStore } from "../../lib/r2.server";
import { publicDb } from "../../lib/supabase";
import { imageExtension, matchesImageSignature, maxImageBytes } from "../../lib/image-types";

import { mediaResponseHeaders } from "../security-foundation/media-cache-policy";
import {discardUnpublishedUpload} from "./media-cleanup.server.ts";
import {serveCachedPublicMedia} from "./public-media-cache.server.ts";
import {publicMediaRuntime} from "./public-media-runtime.server.ts";
import { parseMediaReference, type MediaReference } from "../security-foundation/media-read-policy";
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

/** Private owner reads retain their live session check and never populate the cache. */
async function readAuthorizedMedia(request:Request,reference:MediaReference,indexed:boolean):Promise<Response>{
 const token=request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];
 try{
  const owner=token?await verifyMediaOwner(token,reference.shop):false;
  if(!owner){
   const args={p_store:reference.shop,p_key:reference.key};
   const {data,error}=indexed
    ?await adminDb().rpc("public_media_reference_allowed_indexed",args)
    :await adminDb().rpc("public_media_reference_allowed",args);
   if(error)return mediaReadFailure("reference_error",503,"Não foi possível verificar a imagem.");
   if(data!==true)return mediaReadFailure("reference_denied",404,"Imagem não encontrada.");
  }
 }catch{return mediaReadFailure("reference_error",404,"Imagem não encontrada.");}
 const object=mediaStore();
 if(!object)return mediaReadFailure("storage_configuration",503,"Armazenamento de imagens indisponível.");
 try{
  const result=await object(reference.key);
  if(result.status===404)return mediaReadFailure("object_missing",404,"Imagem não encontrada.");
  const type=result.headers.get("content-type")??"";
  if(result.status!==200||!imageExtension(type))return mediaReadFailure("object_response",502,"Imagem indisponível.");
  const headers=new Headers(mediaResponseHeaders(type));
  const length=result.headers.get("content-length");
  if(length!==null&&/^[0-9]+$/.test(length)&&!result.headers.has("content-encoding"))headers.set("Content-Length",length);
  return new Response(result.body,{headers});
 }catch{return mediaReadFailure("storage_transport",502,"Imagem indisponível.");}
}
/** Same URLs and key validation, with optional indexed authorization and bounded public cache. */
export async function getMedia(request:Request):Promise<Response>{
 const url=new URL(request.url);
 const reference=parseMediaReference(url.searchParams.get("key")??"");
 if(!reference)return mediaReadFailure("invalid_key",404,"Imagem não encontrada.");
 const runtime=await publicMediaRuntime();
 const read=()=>readAuthorizedMedia(request,reference,runtime.indexed);
 return runtime.cache?serveCachedPublicMedia(request,reference,read,runtime.cache):read();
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
