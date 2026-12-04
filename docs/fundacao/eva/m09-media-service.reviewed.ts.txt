import { adminDb } from "../../lib/asaas.server";
import { mediaStore } from "../../lib/r2.server";
import { publicDb } from "../../lib/supabase";
import { imageExtension, matchesImageSignature, maxImageBytes } from "../../lib/image-types";

import { mediaResponseHeaders } from "../security-foundation/media-cache-policy";
import { parseMediaReference, canReadMedia, containsMedia } from "../security-foundation/media-read-policy";
import { verifiedTokenSessionId } from "../storefront-checkout/session-identity.server";

async function verifyMediaOwner(token:string,shop:string):Promise<boolean>{
 const db=adminDb();
 const {data,error}=await db.auth.getUser(token);
 if(error||!data.user)return false;
 const sessionId=verifiedTokenSessionId(token,data.user.id);
 if(!sessionId)return false;
 const merchantDb=publicDb(token);
 if(!merchantDb)return false;
 const [checked,ownership]=await Promise.all([db.rpc("storefront_verify_owner_session",{p_store:shop,p_user:data.user.id,p_session:sessionId}),merchantDb.rpc("owns_store",{store:shop})]);
 return !checked.error&&checked.data===true&&!ownership.error&&ownership.data===true;
}



// For exact public references use narrow queries; canonical public_catalog is
// retained for older URL encodings, categories and query/schema fallback.
async function publishedReference(request:Request,reference:NonNullable<ReturnType<typeof parseMediaReference>>,store:{published?:unknown;suspended_at:string|null}):Promise<boolean|null>{
 const db=adminDb(),shop=reference.shop;
 if(store.suspended_at!==null||!store.published)return false;
 const [access,entitlement]=await Promise.all([db.rpc("shop_available",{store:shop}),db.rpc("store_access_allowed",{shop})]);
 if(access.error||entitlement.error||access.data!==true||entitlement.data!==true)return null;
 if(containsMedia(store.published,reference.key))return true;
 const url=new URL("/api/media",request.url);url.searchParams.set("key",reference.key);
 const urls=[url.href,url.pathname+url.search,url.origin+"/api/media?key="+reference.key,"https://img.kataluu.com.br/"+reference.key];
 const [product,variant]=await Promise.all([
  db.from("products").select("id").eq("store_id",shop).eq("visible",true).overlaps("photos",urls).limit(1),
  db.from("variants").select("id,products!inner(id)").eq("store_id",shop).eq("products.store_id",shop).eq("products.visible",true).in("photo",urls).limit(1),
 ]);
 if(product.error||variant.error)return null;
 if(product.data?.length||variant.data?.length)return true;
 return null;
}

const fail = (status:number,message:string) => Response.json({message},{status,headers:mediaResponseHeaders()});

/** Validate a public media key and stream only approved image types from R2. */
export async function getMedia(request:Request):Promise<Response> {
      const key = new URL(request.url).searchParams.get("key") ?? "";
      const reference=parseMediaReference(key);
      if(!reference)return fail(404,"Imagem não encontrada.");
      const token=request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];
      try {
        const allowed=await canReadMedia(reference,publicDb(),token?()=>verifyMediaOwner(token,reference.shop):null,async id=>{
          const {data,error}=await adminDb().from("stores").select("slug,suspended_at,published").eq("id",id).maybeSingle();
          return error||!data?null:data;
        },(ref,store)=>publishedReference(request,ref,store));
        if(!allowed)return fail(404,"Imagem não encontrada.");
      }catch{return fail(404,"Imagem não encontrada.");}
      const object = mediaStore();
      if (!object) return fail(503, "Armazenamento de imagens indisponível.");
      try {
        const result = await object(key);
        if (result.status === 404) return fail(404, "Imagem não encontrada.");
        const type = result.headers.get("content-type") ?? "";
        if (!result.ok || !imageExtension(type)) return fail(502, "Imagem indisponível.");
        return new Response(result.body, { headers: {
          ...mediaResponseHeaders(type),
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

    try {
      if(!await verifyMediaOwner(token,shop))return fail(403,"Loja indisponível ou sessão encerrada.");
    }catch{return fail(503,"Não foi possível confirmar sua sessão.");}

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
        headers: mediaResponseHeaders(type),
      });
      if (!result.ok) return fail(502, "Falha ao gravar imagem. Tente novamente.");
    } catch {
      return fail(502, "Falha ao gravar imagem. Tente novamente.");
    }
    const url = new URL("/api/media", request.url);
    url.searchParams.set("key", key);
    return Response.json({ url: url.href },{headers:mediaResponseHeaders()});
}
