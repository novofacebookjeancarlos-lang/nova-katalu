import {adminDb} from "../../lib/asaas.server.ts";
import { publicStoreDomain,storeAddress,generatedStoreSlug,validNewStoreSlug } from "../../lib/host-routing.ts";
import {normalizeCustomHostname,checkCustomDns} from "./domain-dns.ts";
import {domainConfig,cloudflareDomains,verificationDetails} from "./cloudflare-domain.server.ts";
import {syncDomainRoute} from "./domain-routing.server.ts";
import {operationalDecision} from "../commerce/operational-authority.server.ts";
const reply=(status:number,data:object)=>Response.json(data,{status,headers:{"Cache-Control":"no-store"}});
const fields="store_id,hostname,cloudflare_id,creation_started_at,hostname_status,ssl_status,dns_ready,dns_checked_at,details,detached_at";
async function domainContext(request:Request){
 const token=request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];if(!token)return null;
 const db=adminDb();const {data:auth,error}=await db.auth.getUser(token);
 if(error||!auth.user?.email_confirmed_at)return null;
 const {data:shop,error:shopError}=await db.from("stores").select("id,slug,published").eq("owner_id",auth.user.id).maybeSingle();
 if(shopError)throw shopError;if(!shop)return null;
 const right=await operationalDecision(db,shop.id,"integration.custom_domain");
 return {db,shop,allowed:right.allowed};
}
export async function domainAccount(request:Request){
 try{
  const ctx=await domainContext(request);if(!ctx)return reply(401,{message:"Entre na conta."});
  const {db,shop,allowed}=ctx;
  const base=process.env.KATALU_SAAS_BASE_DOMAIN||publicStoreDomain;
  const storeUrl=()=>storeAddress(shop.slug,base);
  const config=domainConfig();if(!config)return reply(200,{available:false,allowed,storeUrl:storeUrl(),storeSlug:shop.slug,canChooseAddress:allowed&&generatedStoreSlug(shop.slug),published:!!shop.published,domain:null,message:"A conexão de domínios está indisponível no momento."});
  const read=async()=>{const {data,error}=await db.from("store_custom_domains").select(fields).eq("store_id",shop.id).maybeSingle();if(error)throw error;return data;};
  let row=await read();
  const state=()=>reply(200,{available:true,allowed,storeUrl:storeUrl(),storeSlug:shop.slug,canChooseAddress:allowed&&generatedStoreSlug(shop.slug),published:!!shop.published,target:config.target,domain:row?{hostname:row.hostname,hostnameStatus:row.hostname_status,sslStatus:row.ssl_status,dnsReady:row.dns_ready,details:row.details,detached:!!row.detached_at,checking:!!row.creation_started_at&&!row.cloudflare_id}:null});
  if(request.method==="GET")return state();
  const body=await request.json().catch(()=>null);
  if(!body||!["reserve","verify","detach","chooseAddress"].includes(body.action))return reply(400,{message:"Operação inválida."});
  if(body.action==="detach"){
   if(!row||body.confirm!==true)return reply(400,{message:"Confirme a desconexão."});
   const {error}=await db.from("store_custom_domains").update({detached_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq("store_id",shop.id);
   if(error)throw error;await syncDomainRoute(db,shop.id);row=await read();return state();
  }
  if(!allowed)return reply(403,{code:"COMMERCIAL_DENIED",message:"A conexão está disponível durante o teste grátis e enquanto o plano estiver ativo. Confira a situação do seu acesso."});
  if(body.action==="chooseAddress"){
   if(typeof body.slug!=="string"||!validNewStoreSlug(body.slug)||body.confirm!==true)return reply(400,{message:"Informe um endereço válido e confirme a alteração."});
   if(shop.slug!==body.slug){
    if(!generatedStoreSlug(shop.slug))return reply(409,{message:"O endereço da loja já foi escolhido."});
    const {data:changed,error}=await db.from("stores").update({slug:body.slug}).eq("id",shop.id).eq("slug",shop.slug).is("suspended_at",null).select("slug").maybeSingle();
    if(error?.code==="23505")return reply(409,{message:"Este endereço já está em uso. Escolha outro."});
    if(error||!changed)return reply(409,{message:"Não foi possível confirmar a alteração do endereço. Atualize a página."});
    shop.slug=changed.slug;
   }
   // The existing TLS registration is preserved; only its store route changes.
   if(row)await syncDomainRoute(db,shop.id);
   row=await read();return state();
  }
  if(body.action==="reserve"){
   let host:string;try{host=normalizeCustomHostname(body.hostname,process.env.KATALU_SAAS_BASE_DOMAIN||publicStoreDomain);}catch(e){return reply(400,{message:e instanceof Error?e.message:"Domínio inválido."});}
   const {error}=await db.rpc("reserve_custom_domain",{shop:shop.id,host});
   if(error)return reply(409,{message:"Domínio indisponível ou já vinculado. Confira a loja."});
   row=await read();return state();
  }
  if(!row)return reply(409,{message:"Informe o domínio primeiro."});
  const host=row.hostname,cf=cloudflareDomains(config);
  const dns=await checkCustomDns(host,config.target);
  let details={...row.details,dns};
  // Fail closed immediately when DNS no longer matches, before contacting Cloudflare.
  const checked=await db.from("store_custom_domains").update({dns_ready:dns.ready,dns_checked_at:new Date().toISOString(),details}).eq("store_id",shop.id);
  if(checked.error)throw checked.error;
  if(!dns.ready){await syncDomainRoute(db,shop.id);row=await read();return state();}
  if(!(await cf.fallbackReady()))return reply(503,{message:"Origem Cloudflare ainda não habilitada."});
  let item;
  if(row.cloudflare_id)item=await cf.get(host,row.cloudflare_id);
  else{
   const existing=await cf.lookup(host);
   // Never adopt a pre-existing hostname without a reservation made by this application.
   if(existing&&!row.creation_started_at)return reply(409,{message:"Domínio já registrado na Cloudflare; solicite conciliação."});
   if(existing)item=existing;
   else{
    if(row.creation_started_at)return reply(409,{message:"Criação em conciliação; não será repetida automaticamente."});
    const {data:claim,error}=await db.from("store_custom_domains").update({creation_started_at:new Date().toISOString()})
      .eq("store_id",shop.id).is("creation_started_at",null).is("cloudflare_id",null).select("store_id").maybeSingle();
    if(error)throw error;if(!claim)return reply(409,{message:"Outra verificação em andamento."});
    item=await cf.create(host);
   }
  }
  details={dns,...verificationDetails(item,row.details??{})};
  if(!(await operationalDecision(db,shop.id,"integration.custom_domain")).allowed)
   return reply(409,{code:"COMMERCIAL_DENIED",message:"O direito ao domínio mudou durante a verificação. Reconfirme o contrato."});
  const {error}=await db.from("store_custom_domains").update({cloudflare_id:item.id,hostname_status:item.status,ssl_status:item.ssl?.status??"pending",details,detached_at:null,updated_at:new Date().toISOString()}).eq("store_id",shop.id).eq("hostname",host);
  if(error)throw error;
  await syncDomainRoute(db,shop.id);row=await read();return state();
 }catch{return reply(503,{message:"Não foi possível confirmar o domínio. Tente verificar novamente; nenhum hostname será duplicado."});}
}
