import {imageExtension,maxImageBytes} from "../../lib/image-types.ts";
import {mediaResponseHeaders} from "../security-foundation/media-cache-policy.ts";
import type {MediaReference} from "../security-foundation/media-read-policy.ts";

/** Authorization is never extended on a hit. The deadline starts before SQL,
 * not after R2 or cache.put. This is the maximum reuse window per positive
 * public authorization, not a guarantee of erasing already downloaded bytes. */
export const publicMediaTtlMs=30_000;
const deadlineHeader="X-Katalu-Media-Deadline";
const cacheVersion="v1";
type EdgeCache=Pick<Cache,"match"|"put">;
export type PublicMediaCacheDependencies={
 cache:EdgeCache;
 waitUntil:(task:Promise<unknown>)=>void;
 now?:()=>number;
};
export function publicMediaCacheKey(request:Request,reference:MediaReference):Request|null{
 if(request.method!=="GET"||request.headers.has("authorization")||request.headers.has("cookie")||
    request.headers.has("range")||request.headers.has("if-none-match")||request.headers.has("if-modified-since")||request.headers.has("if-match")||request.headers.has("if-unmodified-since")||request.headers.has("if-range")||
    /(?:no-cache|no-store|max-age=0)/i.test(request.headers.get("cache-control")??"")||
    /no-cache/i.test(request.headers.get("pragma")??""))
  return null;
 const source=new URL(request.url);
 if(source.pathname!=="/api/media"||source.searchParams.getAll("key").length!==1||
   source.searchParams.get("key")!==reference.key)return null;
 const url=new URL("/api/media",source.origin);
 url.searchParams.set("key",reference.key);
 url.searchParams.set("__public_cache",cacheVersion);
 return new Request(url,{method:"GET"});
}
function reusable(response:Response){
 const type=response.headers.get("content-type")??"";
 const raw=response.headers.get("content-length");
 const length=Number(raw);
 // Bound tee/cache memory and reject unknown-size objects, partial content,
 // non-images and any credentials in the stored response.
 return response.status===200&&!!response.body&&!!imageExtension(type)&&
  raw!==null&&Number.isSafeInteger(length)&&length>0&&length<=maxImageBytes&&
  !response.headers.has("set-cookie")&&!response.headers.has("content-range");
}
function seconds(deadline:number,now:number){return Math.max(0,Math.floor((deadline-now)/1000));}
function storedHeaders(response:Response,deadline:number,now:number){
 const h=new Headers(mediaResponseHeaders(response.headers.get("content-type")??undefined));
 h.set("Cache-Control","public, max-age="+seconds(deadline,now)+", must-revalidate");
 h.set(deadlineHeader,String(deadline));
 h.set("Content-Length",response.headers.get("content-length")!);
 return h;
}
function clientResponse(response:Response,deadline:number,now:number,hit:boolean){
 const headers=new Headers(mediaResponseHeaders(response.headers.get("content-type")??undefined));
 // Browsers may reuse only the remaining original authorization window.
 // Never allow a second CDN/intermediary to extend the Worker cache TTL.
 headers.set("Cache-Control","private, max-age="+seconds(deadline,now)+", must-revalidate");
 headers.set("CDN-Cache-Control","no-store");
 headers.set("Cloudflare-CDN-Cache-Control","no-store");
 headers.set("Vary","Authorization, Cookie");
 headers.set("Date",new Date(now).toUTCString());
 headers.set("Expires",new Date(deadline).toUTCString());
 headers.set("X-Katalu-Public-Media-Cache",hit?"HIT":"MISS");
 headers.set("Content-Length",response.headers.get("content-length")!);
 return new Response(response.body,{status:200,headers});
}
async function lookup(cache:EdgeCache,key:Request,now:()=>number){
 try{
  const cached=await cache.match(key);
  if(!cached)return;
  const deadline=Number(cached.headers.get(deadlineHeader));
  const time=now();
  if(reusable(cached)&&Number.isSafeInteger(deadline)&&deadline>time&&deadline<=time+publicMediaTtlMs)
   return clientResponse(cached,deadline,time,true);
  void cached.body?.cancel().catch(()=>{});
 }catch{/* Cache failure never grants access. Fall through to live authorization. */}
}
export async function serveCachedPublicMedia(
 request:Request,reference:MediaReference,readAuthorizedPublic:()=>Promise<Response>,
 deps:PublicMediaCacheDependencies,
):Promise<Response>{
 const key=publicMediaCacheKey(request,reference);
 if(!key)return readAuthorizedPublic();
 const now=deps.now??Date.now;
 const hit=await lookup(deps.cache,key,now);
 if(hit)return hit;
 const deadline=now()+publicMediaTtlMs;
 const response=await readAuthorizedPublic();
 if(!reusable(response))return response;
 const time=now();
 if(deadline<=time){
  void response.body?.cancel().catch(()=>{});
  return Response.json({message:"Não foi possível confirmar a imagem a tempo."},
    {status:503,headers:mediaResponseHeaders()});
 }
 const stored=new Response(response.body,{status:200,headers:storedHeaders(response,deadline,time)});
 const outgoing=clientResponse(stored.clone(),deadline,time,false);
 // Cache API is per data center. No module-global in-flight promises or
 // private bytes; the platform owns the lifetime of the bounded write.
 try{deps.waitUntil(deps.cache.put(key,stored).catch(()=>{}));}
 catch{/* Cache admission failure does not fail the authorized response. */}
 return outgoing;
}
