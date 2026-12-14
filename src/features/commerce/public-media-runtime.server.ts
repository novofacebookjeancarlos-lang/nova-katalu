import type {PublicMediaCacheDependencies} from "./public-media-cache.server.ts";

type MediaRuntime={indexed:boolean;cache?:PublicMediaCacheDependencies};
/** Rollback switch: absence/false uses the previous RPC and no public cache.
 * No Cloudflare service, paid product or bucket policy is provisioned here. */
export async function publicMediaRuntime():Promise<MediaRuntime>{
 try{
  const worker=await import("cloudflare:workers");
  if((worker.env.KATALU_PUBLIC_MEDIA_CACHE_ENABLED??process.env.KATALU_PUBLIC_MEDIA_CACHE_ENABLED)!=="true")
   return {indexed:false};
  try{
   const cache=await caches.open("katalu-public-media-v1");
   return {indexed:true,cache:{cache,waitUntil:task=>worker.waitUntil(task)}};
  }catch{return {indexed:true};}
 }catch{return {indexed:process.env.KATALU_PUBLIC_MEDIA_CACHE_ENABLED==="true"};}
}
