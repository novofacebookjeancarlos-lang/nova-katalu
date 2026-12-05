import {adminDb} from "../../lib/admin-db.server";
import {publicDb} from "../../lib/supabase";
import {verifyMerchantIdentity,verifyMerchantOwner} from "../security-foundation/merchant-owner-session.server";
import {operationalDecision} from "./operational-authority.server.ts";
import {composeIntegrationStatus,providerOperations,type ProviderKey,type ConnectionState} from "./integration-status.ts";

const providers=Object.keys(providerOperations) as ProviderKey[];
const denied=(status:number,code:string,message:string)=>Response.json({code,message},{status,headers:{"Cache-Control":"private, no-store"}});

/** Read-only, tenant-bound snapshot; never returns tokens, account IDs or approval guesses. */
export async function merchantIntegrationStatus(request:Request):Promise<Response>{
 const token=request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];
 if(!token)return denied(401,"MERCHANT_LOGIN_REQUIRED","Entre para consultar as integrações.");
 const shop=new URL(request.url).searchParams.get("storeId")??"";
 if(!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(shop))
  return denied(400,"MERCHANT_STORE_INVALID","Loja inválida.");
 try{
  const db=adminDb(),identity=await verifyMerchantIdentity(db,token);
  if(!identity)return denied(401,"MERCHANT_SESSION_INVALID","Sessão inválida.");
  if(!await verifyMerchantOwner(db,publicDb(token),shop,identity))
   return denied(403,"MERCHANT_STORE_DENIED","Esta loja não pertence à sua conta.");
  const [connections,bling,google,domain,rights]=await Promise.all([
   db.from("commerce_connections").select("provider,expires_at,refresh_started_at").eq("store_id",shop),
   db.from("bling_connections").select("state,refresh_started_at").eq("store_id",shop).maybeSingle(),
   db.from("google_feed_settings").select("enabled,status").eq("store_id",shop).maybeSingle(),
   db.rpc("custom_domain_route_snapshot",{shop}),
   Promise.all(providers.map(provider=>operationalDecision(db,shop,providerOperations[provider]))),
  ]);
  if(connections.error||bling.error||google.error||domain.error)
   return denied(503,"INTEGRATION_STATUS_UNAVAILABLE","Não foi possível consultar o estado das integrações.");
  const connection=(provider:ProviderKey):ConnectionState=>{
   if(provider==="tiktok_shop")return "not_homologated";
   if(provider==="custom_domain")return domain.data?.active===true?"configured":"not_connected";
   if(provider==="google_shopping")return google.data?.enabled===true?"configured":"not_connected";
   if(provider==="bling")return bling.data?.refresh_started_at||bling.data?.state==="reconnect"?"needs_reauthorization":
    bling.data?.state==="connected"?"connected_unverified":"not_connected";
   const item=(connections.data??[]).find(c=>c.provider===provider);
   if(!item)return "not_connected";
   if(item.refresh_started_at||Date.parse(item.expires_at??"")<=Date.now())return "needs_reauthorization";
   return "connected_unverified";
  };
  const items=providers.map((provider,index)=>composeIntegrationStatus(provider,rights[index],connection(provider)));
  return Response.json({version:1,storeId:shop,items},{headers:{"Cache-Control":"private, no-store"}});
 }catch{
  return denied(503,"INTEGRATION_STATUS_UNAVAILABLE","Não foi possível consultar o estado das integrações.");
 }
}
