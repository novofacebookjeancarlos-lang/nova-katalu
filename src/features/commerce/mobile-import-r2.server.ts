import {AwsClient} from "aws4fetch";
import {createHash} from "node:crypto";
import {mediaUuid} from "./media-temp-keys.ts";

export const archivePartSize=5*1024*1024;
export const archiveMaxBytes=150*1024*1024;
export const archiveMaxParts=30;
const prefix="vitrina-zip-import/";
const timeout=()=>AbortSignal.timeout(30000);
const xmlValue=(value:string,name:string)=>{
 const match=new RegExp("<(?:[a-zA-Z0-9]+:)?" + name + ">([^<]+)</(?:[a-zA-Z0-9]+:)?" + name + ">").exec(value);
 return match?.[1]??"";
};
const escapeXml=(value:string)=>value.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");

export function archiveKey(shop:string,job:string):string {
 if(!mediaUuid.test(shop)||!mediaUuid.test(job))throw Error("ARCHIVE_KEY_INVALID");
 return prefix+shop.toLowerCase()+"/"+job.toLowerCase()+".zip";
}
export function archivePlanKey(key:string){
 if(!/^vitrina-zip-import\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.zip$/.test(key))throw Error("ARCHIVE_KEY_INVALID");
 return key+".plan.json";
}
type Credentials={R2_ACCOUNT_ID?:string;R2_BUCKET_NAME?:string;R2_ACCESS_KEY_ID?:string;R2_SECRET_ACCESS_KEY?:string};
function config():Credentials {
 return process.env as Credentials;
}
export function archiveStorage(credentials:Credentials=config()) {
 const {R2_ACCOUNT_ID:id,R2_BUCKET_NAME:bucket,R2_ACCESS_KEY_ID:accessKeyId,R2_SECRET_ACCESS_KEY:secretAccessKey}=credentials;
 if(!id||!bucket||!accessKeyId||!secretAccessKey)throw Error("ARCHIVE_R2_UNAVAILABLE");
 const client=new AwsClient({accessKeyId,secretAccessKey,service:"s3",region:"auto"});
 const base="https://"+id+".r2.cloudflarestorage.com/"+encodeURIComponent(bucket)+"/";
 const url=(key:string,params?:URLSearchParams)=>{
  if(!(key.startsWith(prefix)||new RegExp("^vitrina-media/[0-9a-f-]{36}/product/[0-9a-f-]{36}[.](?:jpg|png|webp|avif)$").test(key))||key.includes("..")||key.includes("?")||key.includes("#"))throw Error("ARCHIVE_KEY_DENIED");
  return base+key.split("/").map(encodeURIComponent).join("/")+(params?"?"+params.toString():"");
 };
 async function request(key:string,init:RequestInit,params?:URLSearchParams){
  return client.fetch(url(key,params),{...init,signal:init.signal??timeout()});
 }
 async function requireOk(response:Response,code:string) {
  if(!response.ok)throw Error(code+"_"+response.status);
  return response;
 }
 return {
  async create(key:string){
   const response=await requireOk(await request(key,{method:"POST",headers:{"Content-Type":"application/zip"}},new URLSearchParams({uploads:""})),"ARCHIVE_CREATE_FAILED");
   const id=xmlValue(await response.text(),"UploadId");
   if(!id||id.length>1000)throw Error("ARCHIVE_UPLOAD_ID_INVALID");
   return id;
  },
  async part(key:string,uploadId:string,number:number,bytes:ArrayBuffer){
   const query=new URLSearchParams({partNumber:String(number),uploadId});
   const response=await requireOk(await request(key,{method:"PUT",body:bytes,headers:{"Content-Type":"application/octet-stream"}},query),"ARCHIVE_PART_FAILED");
   const etag=response.headers.get("etag");
   if(!etag||etag.length>128)throw Error("ARCHIVE_ETAG_UNAVAILABLE");
   return etag;
  },
  async complete(key:string,uploadId:string,parts:readonly {number:number;etag:string}[]){
   if(!parts.length||parts.length>archiveMaxParts)throw Error("ARCHIVE_PART_LIST_INVALID");
   const items=parts.map(p=>"<Part><PartNumber>"+p.number+"</PartNumber><ETag>"+escapeXml(p.etag)+"</ETag></Part>").join("");
   const response=await requireOk(await request(key,{method:"POST",headers:{"Content-Type":"application/xml"},body:"<CompleteMultipartUpload>"+items+"</CompleteMultipartUpload>"},new URLSearchParams({uploadId})),"ARCHIVE_COMPLETE_FAILED");
   if((await response.text()).includes("<Error>"))throw Error("ARCHIVE_COMPLETE_FAILED");
  },
  async abort(key:string,uploadId:string){
   const response=await request(key,{method:"DELETE"},new URLSearchParams({uploadId}));
   if(!response.ok&&response.status!==404)throw Error("ARCHIVE_ABORT_FAILED");
  },
  async head(key:string):Promise<number|null>{
   const result=await request(key,{method:"HEAD"});
   if(result.status===404)return null;
   await requireOk(result,"ARCHIVE_HEAD_FAILED");
   const length=Number(result.headers.get("content-length"));
   if(!Number.isSafeInteger(length)||length<0)throw Error("ARCHIVE_SIZE_UNKNOWN");
   return length;
  },
  async bytes(key:string,first:number,last:number){
   if(!Number.isSafeInteger(first)||first<0||!Number.isSafeInteger(last)||last<first||last-first>=6000000)throw Error("ARCHIVE_RANGE_INVALID");
   const response=await requireOk(await request(key,{method:"GET",headers:{Range:"bytes="+first+"-"+last}}),"ARCHIVE_RANGE_FAILED");
   if(response.status!==206)throw Error("ARCHIVE_RANGE_IGNORED");
   const data=new Uint8Array(await response.arrayBuffer());
   if(data.length!==last-first+1)throw Error("ARCHIVE_RANGE_SHORT");
   return data;
  },
  async hash(key:string):Promise<string>{
   const result=await requireOk(await request(key,{method:"GET",signal:AbortSignal.timeout(180000)}),"ARCHIVE_HASH_FAILED");
   if(!result.body)throw Error("ARCHIVE_READ_FAILED");
   const digest=createHash("sha256");
   const reader=result.body.getReader();
   let count=0;
   try{
    for(;;){
     const part=await reader.read();if(part.done)break;
     count+=part.value.byteLength;
     if(count>archiveMaxBytes)throw Error("ARCHIVE_TOO_LARGE");
     digest.update(part.value);
    }
   } finally {reader.releaseLock();}
   return digest.digest("hex");
  },
  async put(key:string,bytes:Uint8Array,type:string){
   if(bytes.byteLength>5242880)throw Error("ARCHIVE_IMAGE_TOO_LARGE");
   const body=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength) as ArrayBuffer;
   await requireOk(await request(key,{method:"PUT",headers:{"Content-Type":type,"Cache-Control":"private,no-store"},body}),"ARCHIVE_PUT_FAILED");
  },
  async savePlan(key:string,plan:unknown){
   const bytes=new TextEncoder().encode(JSON.stringify(plan));
   if(bytes.length>5*1024*1024)throw Error("ARCHIVE_PLAN_TOO_LARGE");
   await this.put(key,bytes,"application/json");
  },
  async readJson<T>(key:string):Promise<T>{
   const response=await requireOk(await request(key,{method:"GET"}),"ARCHIVE_PLAN_MISSING");
   const bytes=await response.arrayBuffer();
   if(bytes.byteLength>5*1024*1024)throw Error("ARCHIVE_PLAN_TOO_LARGE");
   return JSON.parse(new TextDecoder().decode(bytes)) as T;
  },
  async putFinalPhoto(key:string,bytes:Uint8Array,type:string){
   if(!new RegExp("^vitrina-media/[0-9a-f-]{36}/product/[0-9a-f-]{36}[.](?:jpg|png|webp|avif)$").test(key)||bytes.byteLength>5242880)throw Error("ARCHIVE_MEDIA_KEY_DENIED");
   const known=await this.head(key);
   if(known===bytes.length)return;
   if(known!==null)throw Error("ARCHIVE_MEDIA_COLLISION");
   const body=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength) as ArrayBuffer;
   await requireOk(await request(key,{method:"PUT",headers:{"Content-Type":type,"Cache-Control":"private,no-store"},body}),"ARCHIVE_MEDIA_PUT_FAILED");
  },
  async delete(key:string) {
   if(!key.startsWith(prefix))throw Error("ARCHIVE_DELETE_DENIED");
   const response=await request(key,{method:"DELETE"});
   if(!response.ok&&response.status!==404)throw Error("ARCHIVE_DELETE_FAILED");
  },
 };
}
