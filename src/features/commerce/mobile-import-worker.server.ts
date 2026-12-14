import {adminDb} from "../../lib/admin-db.server.ts";
import {archiveStorage,archivePlanKey} from "./mobile-import-r2.server.ts";
import {planZipImport,prepareImportBatch,verifyAndExtractPhoto,type ArchivePlan} from "./mobile-import-zip.server.ts";
import {mediaUuid} from "./media-temp-keys.ts";

export type ArchiveQueue={send:(body:{jobId:string})=>Promise<void>};
type Job={
 id:string;store_id:string;owner_id:string;archive_key:string;multipart_id:string;
 size_bytes:number;status:string;photo_cursor:number;product_cursor:number;
 photo_total:number;product_total:number;archive_digest:string|null;
 attempts:number;lease_token:string|null;lease_until:string;cleanup_pending:boolean;
};
const active=["queued","scanning","photos","products"];
const past="1970-01-01T00:00:00.000Z";
const jsonError=(error:unknown)=>error instanceof Error?error.message:"ARCHIVE_PROCESS_FAILED";
export async function mobileImportQueue():Promise<ArchiveQueue|null>{
 try {
  const worker=await import("cloudflare:workers");
  const env=worker.env as unknown as {KATALU_IMPORT_QUEUE?:ArchiveQueue};
  return env.KATALU_IMPORT_QUEUE??null;
 }catch{return null;}
}

async function updateJob(id:string,lease:string,values:Record<string,unknown>){
 const db=adminDb();
 const {data,error}=await db.from("catalog_archive_jobs")
  .update({...values,lease_token:null,lease_until:past,updated_at:new Date().toISOString()})
  .eq("id",id).eq("lease_token",lease).select("id").maybeSingle();
 if(error||!data)throw Error("ARCHIVE_CHECKPOINT_FAILED");
}

/** Only the privately owned R2 archive and R2 plan are deleted. Permanent
 * product images are not touched, including when some SQL batches succeeded. */
export async function deleteCompletedArchive(job:Pick<Job,"id"|"archive_key">) {
 const storage=archiveStorage();
 const results=await Promise.allSettled([
  storage.delete(job.archive_key),storage.delete(archivePlanKey(job.archive_key)),
 ]);
 const ok=results.every(x=>x.status==="fulfilled");
 if(ok)await adminDb().from("catalog_archive_jobs")
  .update({cleanup_pending:false,updated_at:new Date().toISOString()}).eq("id",job.id);
 return ok;
}
async function checkpointAndContinue(job:Job,lease:string,values:Record<string,unknown>,queue:ArchiveQueue){
 await updateJob(job.id,lease,values);
 await queue.send({jobId:job.id});
}
const isTerminalError=(message:string)=>/INVALID|UNSUPPORTED|DENIED|COLLISION|LIMIT|MISSING|EXCEEDED|UNSAFE_PATH|TOO_LARGE|FILE_INVALID|PHOTO_TYPE|ENTRY_SIZE|SIZE_MISMATCH/.test(message);

/** Queue messages contain only job IDs. Every invocation processes a bounded
 * stage with R2-range ZIP extraction. 100-product SQL commits reuse the
 * existing canonical atomic writer through a service-only job binding.
 * A queue retry can resume checkpoints without requiring a browser session. */
export async function processMobileArchive(jobId:string,queue:ArchiveQueue){
 if(!mediaUuid.test(jobId))return;
 const db=adminDb();
 const now=new Date().toISOString(),lease=crypto.randomUUID();
 const claim=await db.from("catalog_archive_jobs")
  .update({lease_token:lease,lease_until:new Date(Date.now()+10*60*1000).toISOString(),updated_at:now})
  .eq("id",jobId).in("status",active).lt("lease_until",now).select("*").maybeSingle();
 if(claim.error)throw Error("ARCHIVE_CLAIM_FAILED");
 if(!claim.data){
  // Do not ACK a still-active job: a prior queue invocation might have
  // crashed while holding its 10-minute lease. Retry after it expires.
  const {data:current,error}=await db.from("catalog_archive_jobs")
   .select("status").eq("id",jobId).maybeSingle();
  if(error)throw Error("ARCHIVE_CLAIM_CHECK_FAILED");
  if(current&&active.includes(current.status))throw Error("ARCHIVE_LEASE_BUSY");
  return; // completed or failed jobs are terminal and safe to acknowledge
 }
 const job=claim.data as Job;
 try{
  const storage=archiveStorage();
  if(job.status==="queued"||job.status==="scanning"){
   const length=await storage.head(job.archive_key);
   if(length!==job.size_bytes)throw Error("ARCHIVE_SIZE_MISMATCH");
   const digest=await storage.hash(job.archive_key);
   const plan=await planZipImport(storage,job.archive_key,job.size_bytes,job.store_id,job.id,digest);
   // Avoid copying orphan images when an identical ZIP already has complete
   // canonical receipts (including a previous import on a phone/computer).
   const digests=Array.from({length:Math.ceil(plan.products.length/100)},
    (_,index)=>prepareImportBatch(plan,index).digest);
   const {data:receipts,error:receiptError}=await db.from("catalog_imports")
    .select("digest").eq("store_id",job.store_id).in("digest",digests);
   if(receiptError)throw Error("ARCHIVE_RECEIPT_CHECK_FAILED");
   if((receipts?.length??0)===digests.length){
    await updateJob(job.id,lease,{
     status:"completed",completed_at:new Date().toISOString(),
     archive_digest:digest,product_total:plan.products.length,
     photo_total:plan.photos.length,cleanup_pending:true,attempts:0,
    });
    if(!await deleteCompletedArchive(job))console.warn(JSON.stringify({
     event:"mobile_import",status:"cleanup_retry_required",jobId:job.id
    }));
    return;
   }
   // All metadata, including the validated manifest, lives in R2, never
   // in Supabase Storage or in an SQL blob column.
   await storage.savePlan(archivePlanKey(job.archive_key),plan);
   await checkpointAndContinue(job,lease,{
    status:plan.photos.length?"photos":"products",
    archive_digest:digest,product_total:plan.products.length,
    photo_total:plan.photos.length,attempts:0,error_code:null,
   },queue);
   return;
  }
  const plan=await storage.readJson<ArchivePlan>(archivePlanKey(job.archive_key));
  if(plan.digest!==job.archive_digest||plan.products.length!==job.product_total||
    plan.photos.length!==job.photo_total)throw Error("ARCHIVE_PLAN_INVALID");
  if(job.status==="photos"){
   if(job.photo_cursor>plan.photos.length)throw Error("ARCHIVE_CURSOR_INVALID");
   const last=Math.min(job.photo_cursor+8,plan.photos.length);
   for(let i=job.photo_cursor;i<last;i++){
    const photo=plan.photos[i];
    const bytes=await verifyAndExtractPhoto(storage,job.archive_key,photo);
    await storage.putFinalPhoto(photo.finalKey,bytes,photo.mime);
   }
   await checkpointAndContinue(job,lease,{
    status:last===plan.photos.length?"products":"photos",photo_cursor:last,
    attempts:0,error_code:null,
   },queue);
   return;
  }
  if(job.status==="products"){
   const max=Math.ceil(plan.products.length/100);
   if(job.product_cursor>max)throw Error("ARCHIVE_CURSOR_INVALID");
   if(job.product_cursor===max){
    await updateJob(job.id,lease,{
     status:"completed",completed_at:new Date().toISOString(),
     cleanup_pending:true,error_code:null,attempts:0,
    });
    if(!await deleteCompletedArchive(job))console.warn(JSON.stringify({
     event:"mobile_import",status:"cleanup_retry_required",jobId:job.id
    }));
    return;
   }
   const batch=prepareImportBatch(plan,job.product_cursor);
   // A previous on-device import of exactly this ZIP may have completed
   // the same digest with different final photo URLs; skip its receipt
   // before invoking the collision-safe transactional writer.
   const existing=await db.from("catalog_imports").select("digest")
    .eq("store_id",job.store_id).eq("digest",batch.digest).maybeSingle();
   if(existing.error)throw Error("ARCHIVE_RECEIPT_CHECK_FAILED");
   if(!existing.data){
    const {error}=await db.rpc("catalog_archive_commit_batch",{
     p_job:job.id,p_digest:batch.digest,
     p_categories:batch.categories,p_products:batch.products,
     p_category_photos:batch.categoryPhotos,
    });
    if(error)throw Error(error.message.includes("COMMERCIAL_")?"ARCHIVE_COMMERCIAL_DENIED":"ARCHIVE_BATCH_FAILED");
   }
   await checkpointAndContinue(job,lease,{
    product_cursor:job.product_cursor+1,attempts:0,error_code:null,
   },queue);
   return;
  }
 }catch(error){
  const next=(job.attempts??0)+1,message=jsonError(error),permanent=isTerminalError(message)||next>=5;
  await db.from("catalog_archive_jobs").update({
   attempts:next,error_code:permanent?message.slice(0,100):"ARCHIVE_RETRY_PENDING",
   status:permanent?"failed":job.status,cleanup_pending:permanent,
   lease_token:null,lease_until:past,updated_at:new Date().toISOString(),
  }).eq("id",job.id).eq("lease_token",lease);
  if(permanent){
   try{await deleteCompletedArchive(job);}catch{/* daily recovery owns cleanup */}
   console.warn(JSON.stringify({event:"mobile_import",status:"failed",category:message.slice(0,60)}));
   return;
  }
  throw Error("ARCHIVE_RETRYABLE");
 }
}
/** The already-existing daily cron can recover abandoned multipart sessions
 * and failed cleanup. This is not a frequent database polling loop. */
export async function cleanMobileArchives(){
 const db=adminDb();
 const cutoff=new Date(Date.now()-24*3600*1000).toISOString();
 const {data,error}=await db.from("catalog_archive_jobs").select("*")
  .or("cleanup_pending.eq.true,and(status.eq.uploading,updated_at.lt."+cutoff+")")
  .order("created_at",{ascending:true}).limit(4);
 if(error)throw Error("ARCHIVE_GC_SCAN_FAILED");
 const storage=archiveStorage();
 for(const row of (data??[]) as Job[]){
  if(row.status==="uploading"){
   try{await storage.abort(row.archive_key,row.multipart_id);}catch{/* expired uploads retry tomorrow */}
   await db.from("catalog_archive_jobs").update({
    status:"failed",cleanup_pending:true,error_code:"ARCHIVE_UPLOAD_EXPIRED",
    updated_at:new Date().toISOString()
   }).eq("id",row.id).eq("status","uploading");
  }
  try{await deleteCompletedArchive(row);}catch{/* retry next day */}
 }
 // Last-resort recovery for a queued message lost after process crash.
 // The queue is the immediate trigger; this checks only once daily.
 const queue=await mobileImportQueue();
 if(queue){
  const stale=new Date(Date.now()-15*60*1000).toISOString();
  const {data:pending}=await db.from("catalog_archive_jobs").select("id")
   .in("status",active).lt("lease_until",new Date().toISOString())
   .lt("updated_at",stale).order("updated_at").limit(3);
  for(const item of pending??[])try{await queue.send({jobId:item.id});}
  catch{console.warn(JSON.stringify({event:"mobile_import",category:"daily_requeue_failed"}));}
 }
 // Metadata is intentionally small; clean terminal receipts after 30 days.
 const expired=new Date(Date.now()-30*24*3600*1000).toISOString();
 await db.from("catalog_archive_jobs").delete().in("status",["failed","completed"])
  .eq("cleanup_pending",false).lt("updated_at",expired);
}

/** A single guaranteed-delivery queue payload advances one bounded step. */
export async function consumeMobileArchiveBatch(batch:{
 messages:{body:unknown;ack:()=>void;retry:(options?:{delaySeconds?:number})=>void}[];
},queue:ArchiveQueue){
 for(const message of batch.messages){
  const body=message.body as {jobId?:unknown}|null;
  if(!body||typeof body.jobId!=="string"||!mediaUuid.test(body.jobId)){message.ack();continue;}
  try{await processMobileArchive(body.jobId,queue);message.ack();}
  catch(error){message.retry({delaySeconds:error instanceof Error&&error.message==="ARCHIVE_LEASE_BUSY"?300:90});}
 }
}
