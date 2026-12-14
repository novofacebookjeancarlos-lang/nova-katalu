import type {PublicMediaCacheDependencies} from "./public-media-cache.server.ts";

export function mediaFlags(indexed:unknown,cache:unknown){
 const useIndexed=indexed==="true",requested=cache==="true";
 return {indexed:useIndexed,cacheEnabled:useIndexed&&requested,invalid:requested&&!useIndexed};
}
type MediaRuntime={indexed:boolean;cache?:PublicMediaCacheDependencies};
/** Experimental only; no deployment is authorized. Cache rollback preserves indexed reads. */
export async function publicMediaRuntime():Promise<MediaRuntime>{
 let worker:typeof import("cloudflare:workers")|undefined;
 try{worker=await import("cloudflare:workers");}catch{}
 const flags=mediaFlags(worker?.env.KATALU_PUBLIC_MEDIA_INDEXED_ENABLED??process.env.KATALU_PUBLIC_MEDIA_INDEXED_ENABLED,
  worker?.env.KATALU_PUBLIC_MEDIA_CACHE_ENABLED??process.env.KATALU_PUBLIC_MEDIA_CACHE_ENABLED);
 if(flags.invalid)console.warn(JSON.stringify({event:"media_configuration",code:"CACHE_REQUIRES_INDEXED"}));
 if(!flags.cacheEnabled||!worker)return {indexed:flags.indexed};
 try{
  const cache=await caches.open("katalu-public-media-v1");
  return {indexed:true,cache:{cache,waitUntil:task=>worker.waitUntil(task)}};
 }catch{return {indexed:true};}
}
