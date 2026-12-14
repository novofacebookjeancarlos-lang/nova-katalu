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

/**
 * ZIP/CSV file bytes live first in a private R2 bucket. The promoted result
 * is a definitive media URL; temporary URLs can never enter catalog records.
 * No Supabase Storage copy and no definitive-object cleanup on a failed import.
 */
/**
 * Large catalog archives can take longer than an access token's lifetime.
 * A single silent Supabase session refresh on 401/403 keeps the import moving
 * without weakening the server's tenant and commercial authorization checks.
 * File and JSON request bodies are replayable; do not retry arbitrary streams.
 */
async function importRequest(
 db:SupabaseClient,path:string,init:RequestInit,
):Promise<Response>{
 // getSession is the one owner of refresh-token rotation: Supabase Auth
 // refreshes expired tokens under its own cross-tab lock. Calling
 // refreshSession() for every photo may invalidate a concurrent refresh.
 const currentToken=async()=>{
  const {data,error}=await db.auth.getSession();
  if(error||!data.session?.access_token)
   throw new UserError("Sua sessão expirou. Entre novamente para continuar a importação.");
  return data.session.access_token;
 };
 const send=(token:string)=>fetch(path,{
  ...init,headers:{...init.headers,Authorization:`Bearer ${token}`},
 });
 const original=await currentToken();
 let response=await send(original);
 if(response.status===401){
  // Recover only if the SDK has rotated to a different, valid token.
  // A revoked session can never be re-authorized client-side.
  const latest=await currentToken();
  if(latest===original)
   throw new UserError("Sua sessão expirou. Entre novamente para continuar a importação.");
  response=await send(latest);
  if(response.status===401)
   throw new UserError("Sua sessão expirou. Entre novamente para continuar a importação.");
 }
 return response;
}
export async function uploadImportImage(db:SupabaseClient,shop:string,operation:string,image:File){
 if(!imageExtension(image.type)||!image.size||image.size>maxImageBytes)
  throw new UserError("Use JPG, PNG, WebP ou AVIF de até 5 MB.");
 const staged=await importRequest(db,"/api/media?import_stage=1",{
  method:"POST",headers:{
   "Content-Type":image.type,"X-Shop":shop,"X-Import-Operation":operation,
  },body:image,
 });
 const receipt=await staged.json().catch(()=>null);
 if(!staged.ok||typeof receipt?.key!=="string")
  throw new UserError(receipt?.message??"Não foi possível preparar a foto para importação.");
 const promoted=await importRequest(db,"/api/media?import_promote=1",{
  method:"POST",headers:{"Content-Type":"application/json"},
  body:JSON.stringify({shop,key:receipt.key}),
 });
 const result=await promoted.json().catch(()=>null);
 if(!promoted.ok||typeof result?.url!=="string")
  throw new UserError(result?.message??"Não foi possível concluir o envio da imagem.");
 return result.url as string;
}

/** Idempotent best-effort cancellation; database leases and cron own final cleanup. */
export async function cancelImportImages(db:SupabaseClient,shop:string,operation:string){
 const {data:{session}}=await db.auth.getSession();
 if(!session)return false;
 const response=await fetch("/api/media?import_cancel=1",{
  method:"POST",headers:{Authorization:`Bearer ${session.access_token}`,
   "Content-Type":"application/json"},
  body:JSON.stringify({shop,operation}),
 });
 return response.ok;
}
