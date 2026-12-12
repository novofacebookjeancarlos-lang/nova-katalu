import {mediaTemporaryStore,mediaStore} from "./r2.server.ts";

/** Private R2 binding independent of S3 credentials for public product media. */
type NativeObject={body:ReadableStream<Uint8Array>;httpMetadata?:{contentType?:string};
 writeHttpMetadata?:(headers:Headers)=>void};
type NativeBucket={
 get:(key:string)=>Promise<NativeObject|null>;
 put:(key:string,body:ArrayBuffer|ArrayBufferView|ReadableStream<Uint8Array>|Blob|string|null,
  options?:{onlyIf?:{etagDoesNotMatch:string};httpMetadata?:{contentType:string;cacheControl:string}})=>Promise<unknown|null>;
 delete:(key:string)=>Promise<void>;
};
const validKey=/^vitrina-import\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(?:jpg|png|webp|avif)$/i;

/** Only import intermediates can be read, written or removed. */
export function nativeImportTempStore(bucket:NativeBucket){
 return async(key:string,init?:RequestInit):Promise<Response>=>{
  if(!validKey.test(key))return new Response(null,{status:400});
  const method=(init?.method??"GET").toUpperCase();
  if(method==="GET"){
   const obj=await bucket.get(key);
   if(!obj)return new Response(null,{status:404});
   const headers=new Headers();obj.writeHttpMetadata?.(headers);
   if(!headers.has("Content-Type"))headers.set("Content-Type",obj.httpMetadata?.contentType??"application/octet-stream");
   return new Response(obj.body,{status:200,headers});
  }
  if(method==="PUT"){
   if(!init?.body)return new Response(null,{status:400});
   const headers=new Headers(init.headers);
   const stored=await bucket.put(key,init.body as ArrayBuffer,{
    onlyIf:{etagDoesNotMatch:"*"},httpMetadata:{
     contentType:headers.get("Content-Type")??"application/octet-stream",
     cacheControl:"private, no-store",
    }});
   return new Response(null,{status:stored?201:412});
  }
  if(method==="DELETE"){await bucket.delete(key);return new Response(null,{status:204});}
  return new Response(null,{status:405});
 };
}
/** Worker-native R2 bucket first; legacy separate temporary S3 bucket second.
 * Never silently use the permanent product media bucket for temporary data. */
/** Safety fence for a shared-bucket fallback: no access outside strictly
 * parsed temporary image keys, not even GET or DELETE on definitive objects.
 * Public /api/media never serves this namespace. */
export function namespaceScopedTempStore(
 store:(key:string,init?:RequestInit)=>Promise<Response>
){
 return async(key:string,init?:RequestInit):Promise<Response>=>{
  if(!validKey.test(key))return new Response(null,{status:404});
  return store(key,init);
 };
}

export async function mediaTemporaryStoreAsync(){
 try{
  const cf=await import("cloudflare:workers");
  const bucket=(cf.env as Record<string,unknown>).KATALU_PRIVATE_IMPORT_R2 as NativeBucket|undefined;
  if(bucket&&typeof bucket.get==="function"&&typeof bucket.put==="function"&&
   typeof bucket.delete==="function")return nativeImportTempStore(bucket);
 }catch{/* Cloudflare bindings are not available in Node-only tests. */}
 const separate=mediaTemporaryStore();
 if(separate)return separate;
 // A physically separate private bucket is preferred. When its provisioning
 // is unavailable, the existing R2 account may stage strictly under the
 // unpublishable vitrina-import/ namespace. The public media route admits
 // only permanent media keys and never returns these temporary references.
 const finalStore=mediaStore();
 return finalStore?namespaceScopedTempStore(finalStore):undefined;
}
