import {timingSafeEqual} from "node:crypto";
import {adminDb} from "../../lib/admin-db.server";
import {publicDb} from "../../lib/supabase";
import {mediaTemporaryStoreAsync,mediaFinalStoreAsync} from "../../lib/private-r2-import.server";
import {imageExtension,matchesImageSignature,maxImageBytes} from "../../lib/image-types";
import {verifyMerchantIdentity,verifyMerchantOwner} from "../security-foundation/merchant-owner-session.server";
import {operationalDecision} from "./operational-authority.server.ts";
import {importTempKey,mediaUuid,parseImportTempKey} from "./media-temp-keys.ts";
import {evictPromotedImportTemp} from "./media-temp-eviction.server.ts";

const json=(status:number,data:object)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
const invalid=()=>json(400,{code:"MEDIA_TEMP_INPUT_INVALID",message:"Arquivo ou operação de importação inválida."});
const off=()=>json(503,{code:"MEDIA_TEMP_UNAVAILABLE",message:"Armazenamento temporário indisponível."});
const deny=()=>json(403,{code:"MEDIA_TEMP_DENIED",message:"Esta importação não está autorizada para a loja."});
const unauthenticated=()=>json(401,{code:"MEDIA_TEMP_SESSION_EXPIRED",message:"Sua sessão expirou. Entre novamente para continuar a importação."});
type Scoped={shop:string;db:NonNullable<ReturnType<typeof publicDb>>};
type OwnerResult={scoped:Scoped}|{failure:Response};
async function owner(request:Request,shop:string):Promise<OwnerResult>{
 if(!mediaUuid.test(shop))return {failure:invalid()};
 const token=request.headers.get("authorization")?.match(/^Bearer (\\S+)$/)?.[1];
 if(!token)return {failure:unauthenticated()};
 const merchant=publicDb(token);if(!merchant)return {failure:off()};
 const admin=adminDb();
 // Expired/invalid token is not the same as a tenant entitlement denial.
 const identity=await verifyMerchantIdentity(admin,token);
 if(!identity)return {failure:unauthenticated()};
 if(!await verifyMerchantOwner(admin,merchant,shop,identity))return {failure:deny()};
 return {scoped:{shop,db:merchant}};
}
async function bodyBytes(input:{body:ReadableStream<Uint8Array>|null}){
 const raw=input.body;if(!raw)return null;
 const chunks:Uint8Array[]=[];let used=0;const reader=raw.getReader();
 for(;;){
  const part=await reader.read();if(part.done)break;
  used+=part.value.length;
  if(used>maxImageBytes){await reader.cancel();return null;}
  chunks.push(part.value);
 }
 if(!used)return null;
 const out=new Uint8Array(used);let pos=0;
 for(const chunk of chunks){out.set(chunk,pos);pos+=chunk.length;}
 return out;
}
const digest=async(data:Uint8Array)=>Array.from(new Uint8Array(
 await crypto.subtle.digest("SHA-256",Uint8Array.from(data).buffer))).map(x=>x.toString(16).padStart(2,"0")).join("");
const publicMediaUrl=(request:Request,key:string)=>{
 const url=new URL("/api/media",request.url);url.searchParams.set("key",key);return url.href;
};

/** Stage only into a different, private bucket. The temporary key is NEVER
 * returned as a product/media URL and cannot be read through GET /api/media. */
export async function stageImportImage(request:Request){
 const shop=request.headers.get("x-shop")??"",operation=request.headers.get("x-import-operation")??"";
 const mime=request.headers.get("content-type")??"",extension=imageExtension(mime);
 if(!mediaUuid.test(shop)||!mediaUuid.test(operation)||!extension)return invalid();
 const checked=await owner(request,shop);
 if("failure" in checked)return checked.failure;
 const scoped=checked.scoped;
 const permitted=await operationalDecision(scoped.db,shop,"catalog.import");
 if(!permitted.allowed)return deny();
 const tmp=await mediaTemporaryStoreAsync();if(!tmp){console.error("MEDIA_TEMP_STORAGE_NOT_CONFIGURED");return off();}
 const data=await bodyBytes(request);
 if(!data||!matchesImageSignature(mime,data))return invalid();
 const key=importTempKey(shop,operation,crypto.randomUUID(),extension);
 const checksum=await digest(data);
 const {data:accepted,error}=await scoped.db.rpc("media_temp_reserve",{
  shop,operation_id:operation,object_key:key,bytes:data.length,sha256:checksum,mime,
 });
 if(error||accepted!==true){
  console.error("MEDIA_TEMP_RESERVE_FAILED",error?.code??"rejected");
  // Database quota errors are NOT temporary-storage outages.
  if(error?.message?.includes("MEDIA_TEMP_TOO_MANY_FILES"))
    return json(413,{code:"MEDIA_IMPORT_IMAGE_LIMIT",
      message:"Este arquivo excede o limite de 6.200 fotos por importação. Divida-o em arquivos menores."});
  return json(503,{code:"MEDIA_TEMP_RESERVE_FAILED",
    message:"Não foi possível registrar a foto para importação. Tente novamente; as fotos já enviadas serão reaproveitadas."});
 }
 try{
  const response=await tmp(key,{method:"PUT",headers:{
   "Content-Type":mime,"Cache-Control":"private, no-store","If-None-Match":"*",
  },body:data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength)});
  if(!response.ok)return json(502,{code:"MEDIA_TEMP_WRITE_FAILED",message:"Não foi possível guardar a imagem temporariamente."});
  return json(200,{key});
 }catch{return json(502,{code:"MEDIA_TEMP_WRITE_FAILED",message:"Falha de envio. Refaça a operação."});}
}

/** Promote only the verified staged bytes to a deterministic definitive key.
 * Never DELETE a definitive object in any failure, timeout or retry. */
export async function promoteImportImage(request:Request){
 const body=await request.json().catch(()=>null);
 const shop=body?.shop,key=body?.key;
 if(typeof shop!=="string"||typeof key!=="string")return invalid();
 const decoded=parseImportTempKey(key);
 if(!decoded||decoded.shop!==shop.toLowerCase())return invalid();
 const checked=await owner(request,shop);
 if("failure" in checked)return checked.failure;
 const scoped=checked.scoped;
 const [tmp,definitive]=await Promise.all([mediaTemporaryStoreAsync(),mediaFinalStoreAsync()]);
 if(!tmp||!definitive)return off();
 const {data:claim,error}=await scoped.db.rpc("media_temp_claim_promotion",{shop,object_key:key});
 if(error||!claim||typeof claim!=="object")
  return json(503,{code:"MEDIA_TEMP_PROMOTION_FAILED",
    message:"Não foi possível confirmar a foto enviada. Tente importar novamente."});
 if(claim.state==="promoted"&&claim.finalKey===decoded.finalKey)
  return json(200,{url:publicMediaUrl(request,decoded.finalKey)});
 if(claim.state!=="claimed"||!mediaUuid.test(String(claim.lease??"")))return off();
 try{
  const source=await tmp(key);
  if(!source.ok||source.headers.get("content-type")!==claim.contentType)return off();
  const bytes=await bodyBytes(source);
  if(!bytes||bytes.length!==claim.bytes||bytes.length>maxImageBytes||
     !matchesImageSignature(String(claim.contentType),bytes)||await digest(bytes)!==claim.sha256)return off();
  const saved=await definitive(decoded.finalKey,{method:"PUT",headers:{
   "Content-Type":String(claim.contentType),"If-None-Match":"*",
   "Cache-Control":"private, no-store",
  },body:bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)});
  if(!saved.ok){
   // On an ambiguous retry, an existing object must match byte-for-byte.
   if(saved.status!==412)return off();
   const current=await definitive(decoded.finalKey);
   const currentBytes=current.ok?await bodyBytes(current):null;
   if(!currentBytes||currentBytes.length!==claim.bytes||await digest(currentBytes)!==claim.sha256)return off();
  }
  const committed=await scoped.db.rpc("media_temp_finish_promotion",{
   shop,object_key:key,lease:claim.lease,final_key:decoded.finalKey,
  });
  if(committed.error||committed.data!==true)return off();
  // A verified final copy is now the ONLY catalog image. Remove its staging
  // object immediately; mark the registry clean only after R2 acknowledges
  // DELETE (404 is idempotent). The scheduled GC retries uncertain failures.
  const evicted=await evictPromotedImportTemp(tmp,shop,key,async()=>{
    const {error}=await adminDb().from("media_temp_uploads").update({
      state:"deleted",cleanup_requested:false,deleted_at:new Date().toISOString(),
    }).eq("store_id",shop).eq("object_key",key).eq("state","promoted");
    return !error;
  });
  if(!evicted)console.warn(JSON.stringify({event:"import_temp_eviction",category:"retry_scheduled"}));
  return json(200,{url:publicMediaUrl(request,decoded.finalKey)});
 }catch{return off();}
}

export async function cancelImportImages(request:Request){
 const body=await request.json().catch(()=>null),shop=body?.shop,operation=body?.operation;
 if(typeof shop!=="string"||typeof operation!=="string"||!mediaUuid.test(operation))return invalid();
 const checked=await owner(request,shop);
 if("failure" in checked)return checked.failure;
 const scoped=checked.scoped;
 const {error}=await scoped.db.rpc("media_temp_cancel",{shop,operation_id:operation});
 if(error)return off();
 return json(200,{cancelled:true});
}

/** External maintenance endpoint remains strictly secret-protected. */
export async function cleanupImportImages(request:Request){
 const secret=process.env.MEDIA_TEMP_GC_TOKEN??"",received=request.headers.get("x-media-temp-gc-token")??"";
 if(secret.length<24||received.length!==secret.length||
   !timingSafeEqual(Buffer.from(secret),Buffer.from(received)))return new Response(null,{status:401});
 return runImportTempCleanup();
}

/** Internal Cloudflare scheduled hook, invoked without public HTTP or any
 * optional external token. Keys are namespace-scoped to `vitrina-import/`,
 * and SQL claims + leases prevent deletion of definitive product media. */
export async function runImportTempCleanup(){
 const tmp=await mediaTemporaryStoreAsync();if(!tmp){console.error("MEDIA_TEMP_STORAGE_NOT_CONFIGURED");return off();}
 const db=adminDb();
 // Bound daily recovery to 20 temporary objects so even a Free Worker
 // remains below its external-subrequest cap (claim + 20 deletes + 20
 // acknowledgements + retention). Normal imports evict their own staging.
 const {data:claimed,error}=await db.rpc("media_temp_claim_cleanup",{max_batch:20});
 if(error||!Array.isArray(claimed))return off();
 let removed=0,failed=0;
 for(const row of claimed){
  const decoded=parseImportTempKey(String(row?.key??""));
  const valid=decoded&&decoded.shop===row?.storeId&&mediaUuid.test(String(row?.lease??""));
  let ok=false;
  if(valid)try{
   const result=await tmp(row.key,{method:"DELETE",signal:AbortSignal.timeout(8000)});
   ok=result.ok||result.status===404;
  }catch{/* next scheduled claim retries */}
  const saved=await db.rpc("media_temp_finish_cleanup",{
   shop:row.storeId,object_key:row.key,lease:row.lease,ok,
  });
  if(saved.error)return off();
  if(ok)removed++;else failed++;
 }
 // Tombstones are retained for 24h so a lost promote response can be
 // retried safely. After that, keep only the immutable audit ledger.
 const purgedResult=await db.rpc("media_temp_purge_deleted",{max_batch:100});
 if(purgedResult.error)console.warn(JSON.stringify({
   event:"media_temp_gc",category:"registry_retention",result:"failed",
 }));
 return json(200,{processed:claimed.length,removed,failed,
   purged:purgedResult.error?0:Number(purgedResult.data??0)});
}
