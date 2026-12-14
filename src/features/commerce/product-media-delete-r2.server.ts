import {AwsClient} from "aws4fetch";
import {createHash} from "node:crypto";
import {parseMediaReference} from "../security-foundation/media-read-policy.ts";
import type {R2Credentials} from "../../lib/r2.server.ts";

export const productMediaDeleteBatchSize=300;
type ObjectDelete=(keys:readonly string[])=>Promise<readonly string[]>;

export function validProductMediaKeys(shop:string,keys:readonly string[]){
 return [...new Set(keys)].filter(key=>{
  const ref=parseMediaReference(key);
  return ref?.shop===shop.toLowerCase()&&ref.area==="product";
 });
}
export function confirmedR2Deletions(xml:string,expected:readonly string[]):string[]{
 // R2 keys are UUID paths: XML entities are not needed for any allowed key.
 // Never assume HTTP 200 means every key succeeded; DeleteObjects may return
 // per-object errors. Only exact positive Deleted receipts are acknowledged.
 const wanted=new Set(expected),confirmed=new Set<string>();
 for(const item of xml.matchAll(/<(?:\w+:)?Deleted(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?Deleted>/g)){
  const key=item[1].match(/<(?:\w+:)?Key>([^<]+)<\/(?:\w+:)?Key>/)?.[1];
  if(key&&wanted.has(key))confirmed.add(key);
 }
 return [...confirmed];
}
function s3Delete(bindings:R2Credentials):ObjectDelete|null{
 const {R2_ACCOUNT_ID,R2_BUCKET_NAME,R2_ACCESS_KEY_ID,R2_SECRET_ACCESS_KEY}=bindings;
 if(!R2_ACCOUNT_ID||!R2_BUCKET_NAME||!R2_ACCESS_KEY_ID||!R2_SECRET_ACCESS_KEY)return null;
 const client=new AwsClient({accessKeyId:R2_ACCESS_KEY_ID,secretAccessKey:R2_SECRET_ACCESS_KEY,service:"s3",region:"auto"});
 const base="https://"+R2_ACCOUNT_ID+".r2.cloudflarestorage.com/"+encodeURIComponent(R2_BUCKET_NAME)+"?delete=";
 return async keys=>{
  if(!keys.length)return [];
  if(keys.length>productMediaDeleteBatchSize||keys.some(key=>parseMediaReference(key)?.area!=="product"))
   throw Error("PRODUCT_MEDIA_BATCH_INVALID");
  const xml="<Delete xmlns=\"http://s3.amazonaws.com/doc/2006-03-01/\">"+
   keys.map(key=>"<Object><Key>"+key+"</Key></Object>").join("")+"<Quiet>false</Quiet></Delete>";
  const response=await client.fetch(base,{method:"POST",body:xml,
   headers:{"Content-Type":"application/xml","Content-MD5":createHash("md5").update(xml).digest("base64")},
   signal:AbortSignal.timeout(15000)});
  if(!response.ok)throw Error("PRODUCT_MEDIA_R2_FAILED");
  return confirmedR2Deletions(await response.text(),keys);
 };
}
export async function productMediaDeleteStore():Promise<ObjectDelete|null>{
 try{
  const worker=await import("cloudflare:workers");
  const configured=s3Delete(worker.env as R2Credentials);
  if(configured)return configured;
 }catch{/* Local Node tests and legacy process bindings. */}
 return s3Delete(process.env);
}
