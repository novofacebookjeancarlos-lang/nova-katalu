import type {SupabaseClient} from "@supabase/supabase-js";
import { adminDb } from "../../lib/admin-db.server.ts";
import { mediaStore } from "../../lib/r2.server.ts";
import { canonicalPageUrl, resolveHost, storefrontPageUrl } from "../../lib/host-routing.ts";
import {domainConfig,cloudflareDomains,verificationDetails} from "./cloudflare-domain.server.ts";
import {checkCustomDns,routeRecord,domainPathAllowed, type DomainRoute } from "./domain-dns.ts";
const key=(host:string)=>"vitrina-domain-route/"+host+".json";
export async function syncDomainRoute(db:SupabaseClient,shop:string){
 const {data,error}=await db.rpc("custom_domain_route_snapshot",{shop});
 if(error)throw error;if(!data)return;
 const storage=mediaStore();if(!storage)throw Error("R2 não configurado.");
 const record=routeRecord(data,data.host);if(!record)throw Error("Projeção inválida.");
 const r=await storage(key(record.host),{method:"PUT",headers:{"Content-Type":"application/json","Cache-Control":"no-store"},body:JSON.stringify(record)});
 if(!r.ok)throw Error("Falha ao atualizar rota.");
 const saved=await db.from("store_custom_domains").update({route_synced_at:new Date().toISOString()}).eq("store_id",shop);
 if(saved.error)throw saved.error;
}
export async function refreshDomainRoutes(db:SupabaseClient){
 if(process.env.KATALU_CUSTOM_DOMAINS_ENABLED!=="true")return 0;
 const config=domainConfig();if(!config)return 0;
 const cf=cloudflareDomains(config);
 const {data,error}=await db.from("store_custom_domains").select("store_id,hostname,cloudflare_id,dns_checked_at,detached_at,details")
  .not("cloudflare_id","is",null).order("route_synced_at",{ascending:true,nullsFirst:true}).limit(200);
 if(error)throw error;let failures=0;
 for(const row of data??[]){try{
  // DNS/TLS is rechecked daily, not on visits. A failed validation does not extend an old positive result.
  if(!row.detached_at&&(!row.dns_checked_at||Date.parse(row.dns_checked_at)<Date.now()-24*60*60_000)){
   try{
    const dns=await checkCustomDns(row.hostname,config.target);
    const item=await cf.get(row.hostname,row.cloudflare_id);
    const {error:checked}=await db.from("store_custom_domains").update({dns_ready:dns.ready,hostname_status:item.status,ssl_status:item.ssl?.status??"pending",details:{dns,...verificationDetails(item,row.details??{})},dns_checked_at:new Date().toISOString()}).eq("store_id",row.store_id).eq("cloudflare_id",row.cloudflare_id).is("detached_at",null);
    if(checked)throw checked;
   }catch{
    const {error:blocked}=await db.from("store_custom_domains").update({dns_ready:false}).eq("store_id",row.store_id).eq("cloudflare_id",row.cloudflare_id);
    if(blocked)throw blocked;failures++;
   }
  }
  await syncDomainRoute(db,row.store_id);
 }catch{failures++;}}
 return failures;
}
const deny=(status=404)=>new Response("Domínio indisponível.",{status,headers:{"Cache-Control":"no-store","X-Robots-Tag":"noindex"}});
const redirect=(url:string)=>new Response(null,{status:302,headers:{Location:url,"Cache-Control":"no-store","Referrer-Policy":"no-referrer"}});
async function validBody(request:Request,record:DomainRoute){
 try{
  const cloned=request.clone();const reader=cloned.body?.getReader();if(!reader)return false;
  const chunks:Uint8Array[]=[];let size=0;
  for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>65536){void reader.cancel();return false;}chunks.push(value);}
  const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}
  return JSON.parse(new TextDecoder().decode(bytes)).slug===record.slug;
 }catch{return false;}
}
/** R2 serves current positive routes. Recheck an existing stale/negative record
 * against the exact verified host and store before serving, never redirect to the internal address. */
export async function resolveCustomDomainRequest(request:Request,base:string){
 if(process.env.KATALU_CUSTOM_DOMAINS_ENABLED!=="true")return;
 const url=new URL(request.url),host=url.hostname.toLowerCase();
 if(resolveHost(host,base).kind!=="preview")return;
 if((process.env.KATALU_DOMAIN_PREVIEW_HOSTS??"").split(",").map(s=>s.trim().toLowerCase()).includes(host))return;
 if(!/^(www|loja)\.[a-z0-9.-]+$/.test(host))return deny();
 try{
  const storage=mediaStore();if(!storage)return deny(503);
  const r=await storage(key(host));if(!r.ok)return deny(r.status===404?404:503);
  let record=routeRecord(await r.json(),host);if(!record)return deny();
  if(!record.active||Date.parse(record.validUntil)<=Date.now()){
    const db=adminDb();
    const {data,error}=await db.rpc("custom_domain_route_snapshot",{shop:record.storeId});
    if(error)return deny(503);
    const current=routeRecord(data,host);
    if(!current||current.storeId!==record.storeId||!current.active||Date.parse(current.validUntil)<=Date.now())return deny(request.method==="GET"||request.method==="HEAD"?404:403);
    record=current;
    // Do not write a cached grant after an intervening detach; normal projection owns writes.
  }
  const storefront = { host, slug: record.slug };
  if (request.headers.has("authorization")) return deny(403);
  if (request.method === "GET" || request.method === "HEAD") {
    const page = storefrontPageUrl(url, record.slug);
    if (page) return storefront;
    if (domainPathAllowed(url, record, request.method) && url.pathname.startsWith("/loja/")) {
      const target = canonicalPageUrl(url, base, false, storefront);
      if (target) return redirect(target.href);
    }
  }
  if (!domainPathAllowed(url, record, request.method)) return deny(403);
  if(request.method==="POST"&&!(await validBody(request,record)))return deny(403);
  return undefined;
 }catch{return deny(503);}
}
