import type {SupabaseClient} from "@supabase/supabase-js";
import {mediaStore} from "../../lib/r2.server.ts";
import {feedImageKey,googleFeed,type FeedSource} from "./feed-format.ts";
import {imageDimensions} from "./image-dimensions.ts";
import {operationalDecision} from "../commerce/operational-authority.server.ts";

import {isFeatureVisible} from "../../lib/product-scope.ts";

export const feedEnabled=()=>isFeatureVisible("google_feed")&&process.env.KATALU_GOOGLE_FEED_ENABLED==="true";
type Access={allowed:boolean;host:string;revision:number;token:string;verifiedHost:string|null;validUntil:string};
import {mayReplaceManifest,type Manifest} from "./manifest-policy.ts";
type Store=NonNullable<ReturnType<typeof mediaStore>>;
const tokenPattern=/^[a-f0-9]{64}$/;
const key=(token:string)=>"vitrina-google-feed/"+token+"/manifest.json";
const fileKey=(token:string,version:string,format:string)=>"vitrina-google-feed/"+token+"/versions/"+version+"."+format;
async function manifest(storage:Store,token:string){
 const response=await storage(key(token));
 if(response.status===404)return null;
 if(!response.ok||!response.headers.get("etag"))throw Error("FEED_STORAGE");
 return {value:await response.json() as Manifest,etag:response.headers.get("etag")!};
}
/** CAS plus revision ordering: an older generation cannot overwrite a newer publication or revocation. */
async function publishManifest(storage:Store,token:string,value:Manifest){
 for(let i=0;i<3;i++){
  const old=await manifest(storage,token);
  if(!mayReplaceManifest(old?.value??null,value))return false;
  const response=await storage(key(token),{method:"PUT",headers:{"Content-Type":"application/json","Cache-Control":"no-store",...(old?{"If-Match":old.etag}:{"If-None-Match":"*"})},body:JSON.stringify(value)});
  if(response.ok)return true;
  if(response.status!==412)throw Error("FEED_STORAGE");
 }
 return false;
}
async function access(db:SupabaseClient,shop:string):Promise<Access|null>{
 const {data,error}=await db.rpc("google_feed_access",{shop});if(error)throw error;return data as Access|null;
}
export async function revokeFeedToken(token:string,revision:number){
 if(!tokenPattern.test(token))throw Error("FEED_TOKEN");
 const storage=mediaStore();if(!storage)throw Error("FEED_STORAGE");
 const now=new Date().toISOString();
 if(!await publishManifest(storage,token,{revision,generatedAt:now,observedAt:now,validUntil:now,host:"",active:false}))throw Error("FEED_CONFLICT");
}
export async function syncGoogleFeed(db:SupabaseClient,shop:string,force=false){
 if(!feedEnabled())return;
 const initial=await access(db,shop);if(!initial)return;
 const contract=await operationalDecision(db,shop,"integration.google_shopping");
 if(!contract.allowed){
   await revokeFeedToken(initial.token,initial.revision);
   const {error}=await db.from("google_feed_settings").update({status:"blocked",last_synced_at:new Date().toISOString()}).eq("store_id",shop).eq("revision",initial.revision);
   if(error)throw error;
   return;
 }
 const storage=mediaStore();if(!storage)throw Error("FEED_STORAGE");
 const observedAt=new Date().toISOString();
 const save=async(status:string,diagnostics?:object,published?:number)=>{
  const payload:Record<string,unknown>={status,last_synced_at:observedAt};
  if(diagnostics)payload.diagnostics=diagnostics;
  if(published!==undefined){payload.published_revision=published;payload.last_generated_at=observedAt;}
  const {error}=await db.from("google_feed_settings").update(payload).eq("store_id",shop).eq("token",initial.token).eq("revision",initial.revision);
  if(error)throw error;
 };
 if(!initial.allowed||initial.host!==initial.verifiedHost){
  await revokeFeedToken(initial.token,initial.revision);
  await save(!initial.allowed?"blocked":"verify_host");return;
 }
 const old=await manifest(storage,initial.token);
 if(!force&&old?.value.active&&old.value.revision===initial.revision&&old.value.host===initial.host&&Date.parse(old.value.generatedAt)>Date.now()-24*60*60_000){
  await publishManifest(storage,initial.token,{...old.value,observedAt,validUntil:initial.validUntil});await save("ready");return;
 }
 const {data,error}=await db.rpc("google_feed_source",{shop});
 if(error){await revokeFeedToken(initial.token,initial.revision);await save("invalid",{message:error.message==="FEED_LIMIT"?"Limite piloto de 500 produtos e 5.000 variações.":"Catálogo indisponível."});return;}
 const source=data as FeedSource&{access:Access};
 if(source.access.revision!==initial.revision||source.access.token!==initial.token)return;
 const keys=[...new Set(source.products.flatMap(p=>p.variants.map(v=>feedImageKey(v.photo||p.photos[0]||"",shop)).filter((k):k is string=>!!k)))];
 const dimensions=new Map<string,{width:number;height:number}>();
 for(let i=0;i<keys.length;i+=100){
  const {data,error}=await db.from("google_feed_image_checks").select("object_key,width,height").eq("store_id",shop).in("object_key",keys.slice(i,i+100));
  if(error)throw error;for(const d of data??[])dimensions.set(d.object_key,{width:d.width,height:d.height});
 }
 // Bounded range requests for new immutable keys, never arbitrary remote URLs.
 const missing=keys.filter(k=>!dimensions.has(k));
 for(const objectKey of missing.slice(0,20)){
  const r=await storage(objectKey,{headers:{Range:"bytes=0-65535"}});
  if(!r.ok){if(r.status!==404)throw Error("FEED_STORAGE");const zero={width:0,height:0};const {error}=await db.from("google_feed_image_checks").upsert({store_id:shop,object_key:objectKey,...zero},{onConflict:"store_id,object_key"});if(error)throw error;dimensions.set(objectKey,zero);continue;}
  const reader=r.body?.getReader();if(!reader)continue;
  const chunks:Uint8Array[]=[];let count=0;
  for(;;){const p=await reader.read();if(p.done)break;const remaining=65536-count;chunks.push(p.value.subarray(0,remaining));count+=Math.min(p.value.length,remaining);if(count>=65536){await reader.cancel();break;}}
  const d=imageDimensions(new Uint8Array(Buffer.concat(chunks)))??{width:0,height:0};
  const {error}=await db.from("google_feed_image_checks").upsert({store_id:shop,object_key:objectKey,...d},{onConflict:"store_id,object_key"});
  if(error)throw error;dimensions.set(objectKey,d);
 }
 if(missing.length>20){await save("checking_images",{remaining:missing.length-20});return;}
 const output=googleFeed(source,shop,initial.host,dimensions);
 if(new TextEncoder().encode(output.xml).length>20*1024*1024||new TextEncoder().encode(output.tsv).length>20*1024*1024){await save("invalid",{message:"Arquivo excede o limite do piloto."});return;}
 const version=initial.revision+"-"+crypto.randomUUID(),xml=fileKey(initial.token,version,"xml"),tsv=fileKey(initial.token,version,"tsv");
 for(const [file,body,type] of [[xml,output.xml,"application/xml; charset=utf-8"],[tsv,output.tsv,"text/tab-separated-values; charset=utf-8"]]){
  const result=await storage(file,{method:"PUT",headers:{"Content-Type":type,"If-None-Match":"*","Cache-Control":"private,no-store"},body});
  if(!result.ok)throw Error("FEED_STORAGE");
 }
 const current=await access(db,shop);
 if(!current||!current.allowed||current.token!==initial.token||current.revision!==initial.revision||current.host!==initial.host||current.verifiedHost!==current.host)return;
 const published=await publishManifest(storage,initial.token,{revision:current.revision,observedAt,generatedAt:observedAt,validUntil:current.validUntil,host:current.host,active:true,xml,tsv,count:output.count});
 if(published)await save("ready",{count:output.count,invalid:output.issues.length,issues:output.issues.slice(0,100)},current.revision);
}
export async function refreshGoogleFeeds(db:SupabaseClient){
 if(!feedEnabled())return;
 const {data,error}=await db.from("google_feed_settings").select("store_id").eq("enabled",true).order("last_synced_at",{ascending:true,nullsFirst:true}).limit(5);
 if(error)throw error;let failures=0;
 for(const row of data??[]){try{await syncGoogleFeed(db,row.store_id);}catch{failures++;}}
 if(failures)throw Error("FEED_REFRESH");
}
/** Warm fetch: two R2 reads, zero Supabase reads; revocation/expiry checked before conditional response. */
export async function publicGoogleFeed(request:Request,base:string){
 const url=new URL(request.url),match=/^\/feed\/google\/([a-f0-9]{64})\.(xml|tsv)$/.exec(url.pathname);
 if(!url.pathname.startsWith("/feed/google/"))return;
 const notFound=()=>new Response(null,{status:404,headers:{"Cache-Control":"no-store","X-Robots-Tag":"noindex"}});
 if(!feedEnabled()||!match||url.hostname!==base||!["GET","HEAD"].includes(request.method))return notFound();
 try{
  const storage=mediaStore();if(!storage)return notFound();
  const current=await manifest(storage,match[1]);const v=current?.value;
  if(!v?.active||Date.parse(v.validUntil)<=Date.now()||Date.parse(v.generatedAt)<=Date.now()-24*60*60_000)return notFound();
  const file=match[2]==="xml"?v.xml:v.tsv;
  if(!file||!file.startsWith("vitrina-google-feed/"+match[1]+"/versions/")||!file.endsWith("."+match[2]))return notFound();
  const object=await storage(file,{method:request.method});if(!object.ok)return notFound();
  const etag=object.headers.get("etag"),last=object.headers.get("last-modified");
  const headers=new Headers({"Content-Type":match[2]==="xml"?"application/xml; charset=utf-8":"text/tab-separated-values; charset=utf-8","Cache-Control":"private, max-age=0, must-revalidate","X-Content-Type-Options":"nosniff","X-Robots-Tag":"noindex"});
  if(etag)headers.set("ETag",etag);if(last)headers.set("Last-Modified",last);
  if(etag&&request.headers.get("if-none-match")===etag){await object.body?.cancel();return new Response(null,{status:304,headers});}
  if(!request.headers.has("if-none-match")&&last&&request.headers.has("if-modified-since")&&Date.parse(last)<=Date.parse(request.headers.get("if-modified-since")!)){await object.body?.cancel();return new Response(null,{status:304,headers});}
  return new Response(request.method==="HEAD"?null:object.body,{headers});
 }catch{return new Response(null,{status:503,headers:{"Cache-Control":"no-store"}});}
}
