import {timingSafeEqual} from "node:crypto";
import {z} from "zod";
import {adminDb} from "../../lib/asaas.server";
import {feedEnabled,syncGoogleFeed,revokeFeedToken,refreshGoogleFeeds} from "./feed-storage.server";
import {googleVerificationToken} from "./site-verification";
import {validGtin} from "./feed-format";
const metadata=z.object({variant:z.string().uuid(),brand:z.string().trim().max(70),gtin:z.string().trim().max(14),mpn:z.string().trim().max(70),
 identifierExists:z.boolean(),condition:z.enum(["new","used","refurbished"]),googleCategory:z.string().trim().max(200),
 gender:z.enum(["","male","female","unisex"]),ageGroup:z.enum(["","newborn","infant","toddler","kids","adult"])});
const schema=z.discriminatedUnion("op",[
 z.object({op:z.literal("enable"),host:z.string().max(253),confirmed:z.literal(true)}),
 z.object({op:z.literal("disable"),confirmed:z.literal(true)}),
 z.object({op:z.literal("rotate"),confirmed:z.literal(true)}),
 z.object({op:z.literal("refresh")}),
 z.object({op:z.literal("verification"),value:z.string().max(512)}),
 z.object({op:z.literal("metadata"),...metadata.shape})
]);
const reply=(status:number,body:object)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
export async function googleFeedJob(request:Request){
 const expected=Buffer.from(process.env.GOOGLE_FEED_JOB_TOKEN??""),given=Buffer.from(request.headers.get("x-google-feed-job-token")??"");
 if(expected.length<24||expected.length!==given.length||!timingSafeEqual(expected,given))return reply(401,{message:"Não autorizado."});
 try{await refreshGoogleFeeds(adminDb());return reply(200,{ok:true});}catch{return reply(503,{message:"Atualização parcial."});}
}
export async function googleFeedAccount(request:Request){
 try{
  const bearer=request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];if(!bearer)return reply(401,{message:"Entre na conta."});
  const db=adminDb();const {data:auth,error}=await db.auth.getUser(bearer);
  if(error||!auth.user?.email_confirmed_at)return reply(401,{message:"Entre na conta."});
  const {data:shop,error:shopError}=await db.from("stores").select("id,slug,sales_mode,google_site_verification").eq("owner_id",auth.user.id).maybeSingle();
  if(shopError||!shop)return reply(403,{message:"Loja indisponível."});
  const {data:allowed,error:entitlementError}=await db.rpc("upgrade_entitlement_allowed",{shop:shop.id,requested_kind:"google_feed"});
  if(entitlementError)throw entitlementError;
  const available=feedEnabled()&&allowed===true;
  const read=async()=>{const {data,error}=await db.from("google_feed_settings").select("token,enabled,verified_host,revision,published_revision,last_generated_at,last_synced_at,status,diagnostics").eq("store_id",shop.id).maybeSingle();if(error)throw error;return data;};
  let config=await read();
  let verificationToken: string | null = shop.google_site_verification;
  const {data:domain}=await db.rpc("custom_domain_route_snapshot",{shop:shop.id});
  const host=domain?.active===true?String(domain.host):shop.slug+".kataluu.com.br";
  if(request.method==="POST"){
   if(Number(request.headers.get("content-length"))>4000)return reply(413,{message:"Solicitação inválida."});
   const reader=request.body?.getReader();if(!reader)return reply(400,{message:"Solicitação inválida."});
   const chunks:Uint8Array[]=[];let bytes=0;for(;;){const part=await reader.read();if(part.done)break;bytes+=part.value.length;if(bytes>4000){await reader.cancel();return reply(413,{message:"Solicitação inválida."});}chunks.push(part.value);}
   const input=schema.safeParse(JSON.parse(Buffer.concat(chunks).toString("utf8")));if(!input.success)return reply(400,{message:"Solicitação inválida."});
   const value=input.data;
   if(value.op==="disable"||value.op==="rotate"){
    if(!config)return reply(409,{message:"Feed ainda não criado."});
    const old=config.token,rev=Number(config.revision)+1;
    const payload=value.op==="disable"?{enabled:false,revision:rev,status:"disabled"}:{token:crypto.randomUUID().replaceAll("-","")+crypto.randomUUID().replaceAll("-",""),revision:rev,published_revision:null,status:"pending"};
    const {data,error}=await db.from("google_feed_settings").update(payload).eq("store_id",shop.id).eq("revision",config.revision).select("token").maybeSingle();
    if(error||!data)throw Error("FEED_CONFLICT");
    await revokeFeedToken(old,rev);
    if(value.op==="rotate"&&available)await syncGoogleFeed(db,shop.id);
   }else{
    if(!available)return reply(403,{message:"Upgrade ainda indisponível."});
    if(shop.sales_mode!=="storefront")return reply(409,{message:"O piloto exige loja virtual com checkout online."});
    if(value.op==="verification"){
     const token=value.value.trim()?googleVerificationToken(value.value):null;
     if(token===undefined)return reply(400,{message:"Cole a tag HTML de verificação do Google ou somente o código do campo content."});
     const {data,error}=await db.from("stores").update({google_site_verification:token})
      .eq("id",shop.id).eq("owner_id",auth.user.id).select("google_site_verification").maybeSingle();
     if(error||!data)throw Error("VERIFICATION_UPDATE_FAILED");
     verificationToken=data.google_site_verification;
    }else if(value.op==="enable"){
     if(value.host!==host)return reply(409,{message:"O endereço da loja mudou; confira a verificação no Merchant Center."});
     if(!config){
      const {error}=await db.from("google_feed_settings").insert({store_id:shop.id,enabled:true,verified_host:host,verified_at:new Date().toISOString()});if(error)throw error;
     }else{
      const {data,error}=await db.from("google_feed_settings").update({enabled:true,verified_host:host,verified_at:new Date().toISOString(),revision:Number(config.revision)+1,status:"pending"}).eq("store_id",shop.id).eq("revision",config.revision).select("token").maybeSingle();
      if(error||!data)throw Error("FEED_CONFLICT");
     }
     await syncGoogleFeed(db,shop.id);
    }else if(value.op==="refresh"){await syncGoogleFeed(db,shop.id);}
    else{
     const {data:variant,error}=await db.from("variants").select("id").eq("store_id",shop.id).eq("id",value.variant).maybeSingle();
     if(error||!variant)return reply(404,{message:"Variação indisponível."});
     if(value.gtin&&!validGtin(value.gtin))return reply(400,{message:"GTIN inválido."});
     if(!value.identifierExists&&(value.brand||value.gtin||value.mpn))return reply(400,{message:"Não marque ausência de identificador se o produto tem marca, GTIN ou MPN."});
     const {error:writeError}=await db.from("google_feed_variant_meta").upsert({store_id:shop.id,variant_id:value.variant,brand:value.brand||null,gtin:value.gtin||null,mpn:value.mpn||null,identifier_exists:value.identifierExists,condition:value.condition,google_category:value.googleCategory||null,gender:value.gender||null,age_group:value.ageGroup||null},{onConflict:"variant_id"});
     if(writeError)throw writeError;
    }
   }
   config=await read();
  }
  const page=Math.floor(Math.max(0,Math.min(100,Number(new URL(request.url).searchParams.get("page"))||0)));
  const products=available?await db.from("products").select("id,name,variants(id,label,google_feed_variant_meta(*))").eq("store_id",shop.id).eq("visible",true).order("name").order("id").range(page*20,page*20+19):{data:[],error:null};
  if(products.error)throw products.error;
  return reply(200,{available,host,mode:shop.sales_mode,verificationToken,config:config?{...config,url:"https://kataluu.com.br/feed/google/"+config.token+".xml",tsvUrl:"https://kataluu.com.br/feed/google/"+config.token+".tsv",token:undefined}:null,products:products.data??[],page});
 }catch{return reply(503,{message:"Não foi possível concluir a operação. Consulte o estado do feed."});}
}
