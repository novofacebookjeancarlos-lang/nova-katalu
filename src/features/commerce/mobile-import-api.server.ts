import {adminDb} from "../../lib/admin-db.server.ts";
import {publicDb} from "../../lib/supabase.ts";
import {verifyMerchantIdentity,verifyMerchantOwner} from "../security-foundation/merchant-owner-session.server.ts";
import {operationalDecision} from "./operational-authority.server.ts";
import {archiveStorage,archiveKey,archivePartSize,archiveMaxBytes} from "./mobile-import-r2.server.ts";
import {mobileImportQueue} from "./mobile-import-worker.server.ts";
import {mediaUuid} from "./media-temp-keys.ts";

type Job={
 id:string;store_id:string;owner_id:string;original_name:string;size_bytes:number;
 archive_key:string;multipart_id:string;parts:{number:number;etag:string}[];
 status:string;photo_cursor:number;product_cursor:number;photo_total:number;
 product_total:number;error_code:string|null;cleanup_pending:boolean;
};
const send=(status:number,data:object)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
const denied=()=>send(403,{message:"Esta loja não está autorizada para importação."});
const bad=(message:string)=>send(400,{message});
async function boundedPartBytes(request:Request,expected:number):Promise<ArrayBuffer|null>{
 if(!request.body)return null;
 const reader=request.body.getReader(),chunks:Uint8Array[]=[];let total=0;
 for(;;){
  const part=await reader.read();if(part.done)break;
  total+=part.value.byteLength;
  if(total>expected){await reader.cancel();return null;}
  chunks.push(part.value);
 }
 if(total!==expected)return null;
 const bytes=new Uint8Array(total);let offset=0;
 for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
 return bytes.buffer;
}
async function authorize(request:Request,shop:string) {
 if(!mediaUuid.test(shop))return null;
 const token=request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];
 if(!token)return null;
 const merchant=publicDb(token);if(!merchant)return null;
 const admin=adminDb();
 const identity=await verifyMerchantIdentity(admin,token);
 if(!identity||!await verifyMerchantOwner(admin,merchant,shop,identity))return null;
 return {identity,merchant};
}
function summary(j:Job){
 const uploadedBytes=Math.min(j.size_bytes,j.parts.length*archivePartSize);
 return {
  id:j.id,name:j.original_name,size:j.size_bytes,state:j.status,
  parts:j.parts.map(p=>p.number),uploadedBytes,
  uploadedParts:j.parts.length,requiredParts:Math.ceil(j.size_bytes/archivePartSize),
  photosDone:j.photo_cursor,photosTotal:j.photo_total,
  productsDone:Math.min(j.product_cursor*100,j.product_total),productsTotal:j.product_total,
  error:j.error_code,cleanupPending:j.cleanup_pending,
 };
}
async function lookup(shop:string,ownerId:string,id?:string){
 const db=adminDb();
 let q=db.from("catalog_archive_jobs").select("*").eq("store_id",shop).eq("owner_id",ownerId);
 if(id)q=q.eq("id",id);
 else q=q.in("status",["uploading","queued","scanning","photos","products"])
  .order("created_at",{ascending:false}).limit(1);
 const {data,error}=await q.maybeSingle();
 if(error)throw Error("ARCHIVE_LOOKUP_FAILED");
 return (data??null) as Job|null;
}
export async function mobileImportStatus(request:Request){
 const url=new URL(request.url),shop=url.searchParams.get("shop")??"",id=url.searchParams.get("job")??"";
 if(id&&!mediaUuid.test(id))return bad("Importação inválida.");
 const auth=await authorize(request,shop);
 if(!auth)return denied();
 try{
  const job=await lookup(shop,auth.identity.actor,id||undefined);
  return send(200,{job:job?summary(job):null});
 }catch{return send(503,{message:"Não foi possível consultar a importação."});}
}
export async function mobileImportPost(request:Request){
 const url=new URL(request.url),shop=request.headers.get("x-shop")??"";
 const action=url.searchParams.get("action")??"";
 if(!["start","part","complete","resume"].includes(action))return bad("Ação de importação inválida.");
 const auth=await authorize(request,shop);
 if(!auth)return denied();
 try{
  const db=adminDb();
  if(action==="start"){
   const input=await request.json().catch(()=>null);
   const name=typeof input?.name==="string"?input.name.trim():"";
   const size=Number(input?.size);
   if(!/\.zip$/i.test(name)||name.length>255||name.length<5||!Number.isSafeInteger(size)||size<1||size>archiveMaxBytes)
    return bad("Selecione um ZIP de até 150 MB.");
   const right=await operationalDecision(auth.merchant,shop,"catalog.import");
   if(!right.allowed)return denied();
   const existing=await lookup(shop,auth.identity.actor);
   if(existing){
    return existing.original_name===name&&existing.size_bytes===size
     ?send(200,{job:summary(existing)})
     :send(409,{message:"Já existe uma importação em andamento nesta loja. Conclua a anterior primeiro."});
   }
   const id=crypto.randomUUID(),key=archiveKey(shop,id),storage=archiveStorage();
   const uploadId=await storage.create(key);
   const created=await db.from("catalog_archive_jobs").insert({
    id,store_id:shop,owner_id:auth.identity.actor,original_name:name,size_bytes:size,
    archive_key:key,multipart_id:uploadId,
   }).select("*").single();
   if(created.error||!created.data){
    await storage.abort(key,uploadId).catch(()=>{});
    return send(409,{message:"Esta loja já possui uma importação em andamento."});
   }
   return send(201,{job:summary(created.data as Job)});
  }
  const id=request.headers.get("x-import-job")??"";
  if(!mediaUuid.test(id))return bad("Importação inválida.");
  const job=await lookup(shop,auth.identity.actor,id);
  if(!job)return denied();
  if(action==="resume"||action==="complete"&&job.status!=="uploading"){
   if(job.status==="queued"){
    const queue=await mobileImportQueue();
    if(!queue)return send(503,{message:"Processamento em segundo plano indisponível."});
    await queue.send({jobId:job.id});
   }
   return send(200,{job:summary(job)});
  }
  if(job.status!=="uploading")return send(409,{message:"O envio já terminou.",job:summary(job)});
  const storage=archiveStorage();
  if(action==="part"){
   const part=Number(request.headers.get("x-import-part"));
   const expected=Math.min(archivePartSize,job.size_bytes-(part-1)*archivePartSize);
   if(!Number.isSafeInteger(part)||part<1||part>30||expected<1)return bad("Parte de ZIP inválida.");
   const reported=Number(request.headers.get("content-length"));
   if(Number.isFinite(reported)&&reported>archivePartSize)return bad("Parte maior que 5 MB.");
   const bytes=await boundedPartBytes(request,expected);
   if(!bytes)return bad("A parte do arquivo está incompleta ou ultrapassa 5 MB.");
   const etag=await storage.part(job.archive_key,job.multipart_id,part,bytes);
   const stored=await db.rpc("catalog_archive_record_part",{
    p_job:id,p_number:part,p_etag:etag,p_bytes:bytes.byteLength,
   });
   if(stored.error)throw Error("ARCHIVE_PART_RECEIPT_FAILED");
   const fresh=await lookup(shop,auth.identity.actor,id);
   return send(200,{job:fresh?summary(fresh):null});
  }
  const total=Math.ceil(job.size_bytes/archivePartSize);
  if(job.parts.length!==total||job.parts.some((part,index)=>part.number!==index+1||!part.etag))
   return bad("O ZIP ainda não foi enviado completamente.");
  try {await storage.complete(job.archive_key,job.multipart_id,job.parts);}
  catch(error) {
   // An interrupted completion can have succeeded on R2 before the browser
   // received its response. Reconcile the durable object, never start over.
   if(await storage.head(job.archive_key)!==job.size_bytes)throw error;
  }
  if(await storage.head(job.archive_key)!==job.size_bytes)throw Error("ARCHIVE_MISSING_AFTER_COMPLETE");
  const updated=await db.from("catalog_archive_jobs")
   .update({status:"queued",updated_at:new Date().toISOString()})
   .eq("id",job.id).eq("status","uploading").select("*").maybeSingle();
  if(updated.error||!updated.data)throw Error("ARCHIVE_QUEUE_TRANSITION_FAILED");
  const queue=await mobileImportQueue();
  if(!queue)return send(503,{message:"ZIP recebido, mas a fila está indisponível. Use Retomar processamento."});
  await queue.send({jobId:job.id});
  return send(200,{job:summary(updated.data as Job)});
 }catch(error) {
  const category=error instanceof Error?error.message:"ARCHIVE_UNAVAILABLE";
  console.warn(JSON.stringify({event:"mobile_import_api",action,category:category.slice(0,80)}));
  return send(503,{message:"Não foi possível concluir esta etapa. Tente novamente sem reenviar as partes já confirmadas."});
 }
}
