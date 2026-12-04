import {z} from "zod";
import {blingReturnUrl,type BlingReturn} from "./bling-return";
import {adminDb} from "../../lib/asaas.server";
import {seal,unsealBling,randomState,stateDigest} from "../commerce/oauth-crypto.server";
import {blingEnabled,callbackUrl,blingAuthorize,blingToken,blingProducts,BlingTokenError} from "./bling-provider";
type Db=ReturnType<typeof adminDb>;
const reply=(status:number,data:object,headers:Record<string,string>={})=>Response.json(data,{status,headers:{"Cache-Control":"private,no-store","Referrer-Policy":"no-referrer",...headers}});
const cookie=(value:string,age:number)=>"__Host-katalu-bling="+value+"; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age="+age;
const id=z.string().uuid();
const input=z.discriminatedUnion("op",[z.object({op:z.literal("link"),preview:id,products:z.array(z.string().regex(/^\d{1,16}$/)).min(1).max(20)}),z.object({op:z.literal("sync-settings"),enabled:z.boolean(),contact:z.string().regex(/^[1-9][0-9]{0,14}$/).nullable()}),z.object({op:z.literal("connect"),confirm:z.literal(true)}),z.object({op:z.literal("disconnect"),confirm:z.literal(true)}),z.object({op:z.literal("preview"),page:z.number().int().min(1).max(1000)}),z.object({op:z.literal("import"),preview:id,products:z.array(z.string().regex(/^\d{1,16}$/)).min(1).max(20)})]);
const config=()=>({id:process.env.BLING_CLIENT_ID??"",secret:process.env.BLING_CLIENT_SECRET??""});
async function rpc(db:Db,name:string,args:object){const {data,error}=await db.rpc(name,args);if(error)throw Error(error.message);return data;}
async function oauthBackoff(db:Db){
 const {data,error}=await db.from("bling_oauth_backoff").select("retry_at").eq("singleton",true).gt("retry_at",new Date().toISOString()).maybeSingle();
 if(error)throw Error("BLING_BACKOFF_STORAGE");
 return data?.retry_at as string|undefined;
}
async function extendBackoff(db:Db,error:BlingTokenError){
 if(error.retryAt)await rpc(db,"bling_extend_oauth_backoff",{retry_after:error.retryAt});
}
async function saveTokens(db:Db,shop:string,tokens:Awaited<ReturnType<typeof blingToken>>,generation:string,mode:"connect"|"refresh"){
 const payload={encrypted_access:seal(tokens.access_token,shop,"bling"),encrypted_refresh:seal(tokens.refresh_token,shop,"bling"),expires_at:new Date(Date.now()+tokens.expires_in*1000).toISOString(),state:"connected",refresh_started_at:null,updated_at:new Date().toISOString()};
 let update=db.from("bling_connections").update(payload).eq("store_id",shop).eq("generation",generation);
 if(mode==="connect")update=update.eq("state","connecting");else update=update.eq("state","connected").not("refresh_started_at","is",null);
 const {data,error}=await update.select("store_id").maybeSingle();if(error||!data)throw Error("BLING_RECONNECT");
}
export async function blingCallback(request:Request){
 const redirect=(result:BlingReturn)=>new Response(null,{status:303,headers:{Location:blingReturnUrl(result),"Set-Cookie":cookie("",0),"Cache-Control":"no-store","Referrer-Policy":"no-referrer"}});
 try{
  if(!blingEnabled())return redirect("unavailable");
  const url=new URL(request.url);
  if(url.origin+url.pathname+"?bling_callback=1"!==callbackUrl)return redirect("error");
  const state=url.searchParams.get("state")??"",code=url.searchParams.get("code")??"";
  const stored=request.headers.get("cookie")?.split(";").map(s=>s.trim()).find(s=>s.startsWith("__Host-katalu-bling="))?.split("=")[1];
  if(!/^[A-Za-z0-9_-]{43}$/.test(state)||!stored||stateDigest(state)!==stored||!code||code.length>4096)return redirect("error");
  const db=adminDb(),ctx=await rpc(db,"bling_consume_state",{state_digest:stored}),cfg=config();
  if(await oauthBackoff(db))return redirect("rate_limited");
  let tokens:Awaited<ReturnType<typeof blingToken>>;
  try{tokens=await blingToken("authorization_code",code,cfg.id,cfg.secret);}
  catch(error){
   const rejected=error instanceof BlingTokenError?error:undefined;
   console.warn("Bling OAuth exchange failed",{stage:rejected?.stage??"unknown",status:rejected?.status,providerCode:rejected?.providerCode});
   if(rejected?.status===429){
    await extendBackoff(db,rejected);
    return redirect("rate_limited");
   }
   return redirect(rejected?.providerCode==="invalid_client"||rejected?.status===401?"credentials":"oauth_rejected");
  }
  if(!await rpc(db,"bling_access",{shop:ctx.shop,actor:ctx.actor}))return redirect("error");
  try{await saveTokens(db,ctx.shop,tokens,ctx.generation,"connect");}
  catch{
   console.warn("Bling OAuth connection could not be stored");
   return redirect("storage_error");
  }
  return redirect("connected");
 }catch{return redirect("error");}
}
export async function accessToken(db:Db,shop:string){
 const {data:conn,error}=await db.from("bling_connections").select("*").eq("store_id",shop).eq("state","connected").maybeSingle();
 if(error||!conn||!conn.encrypted_access||!conn.encrypted_refresh||conn.refresh_started_at)throw Error("BLING_RECONNECT");
 // Conservative per-store serialization for token acquisition.
 const now=new Date().toISOString();
 const claim=await db.from("bling_connections").update({request_until:new Date(Date.now()+30000).toISOString()}).eq("store_id",shop).eq("generation",conn.generation).eq("state","connected").or("request_until.is.null,request_until.lt."+now).select("store_id").maybeSingle();
 if(claim.error||!claim.data)throw Error("BLING_LIMIT");
 if(Date.parse(conn.expires_at??"")>Date.now()+60000){
  try {
   return {access:await unsealBling(conn.encrypted_access,shop),generation:conn.generation};
  } catch {
   console.warn("Bling access token could not be decrypted");
   throw Error("BLING_TOKEN_STORAGE");
  }
 }
 if(await oauthBackoff(db))throw Error("BLING_LIMIT");
 const reservation=await db.from("bling_connections").update({refresh_started_at:now}).eq("store_id",shop).eq("generation",conn.generation).eq("state","connected").is("refresh_started_at",null).select("store_id").maybeSingle();
 if(reservation.error||!reservation.data)throw Error("BLING_RECONNECT");
 try{
  const cfg=config(),tokens=await blingToken("refresh_token",await unsealBling(conn.encrypted_refresh,shop),cfg.id,cfg.secret);
  await saveTokens(db,shop,tokens,conn.generation,"refresh");return {access:tokens.access_token,generation:conn.generation};
 }catch(error){
  if(error instanceof BlingTokenError&&error.status===429){
   await db.from("bling_connections").update({refresh_started_at:null})
    .eq("store_id",shop).eq("generation",conn.generation).eq("refresh_started_at",now);
   await extendBackoff(db,error);
   throw error;
  }
  await db.from("bling_connections").update({state:"reconnect"}).eq("store_id",shop).eq("generation",conn.generation);
  throw Error("BLING_RECONNECT");
 }
}
export async function blingAccount(request:Request){
 try{
  const url=new URL(request.url);if(url.hostname!=="app.kataluu.com.br")return reply(403,{message:"Abra o painel oficial."});
  const bearer=request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];if(!bearer)return reply(401,{message:"Entre na conta."});
  const db=adminDb();const {data:auth,error}=await db.auth.getUser(bearer);
  if(error||!auth.user?.email_confirmed_at)return reply(401,{message:"Entre na conta."});
  const {data:store,error:shopError}=await db.from("stores").select("id").eq("owner_id",auth.user.id).maybeSingle();
  if(shopError||!store)return reply(403,{message:"Loja indisponível."});
  const shop=store.id,actor=auth.user.id,allowed=blingEnabled()&&await rpc(db,"bling_access",{shop,actor})===true;
  const state=async()=>{const {data,error}=await db.from("bling_connections").select("state,updated_at,refresh_started_at").eq("store_id",shop).maybeSingle();if(error)throw error;return reply(200,{allowed,retryAt:allowed?await oauthBackoff(db):undefined,connection:data?.refresh_started_at?"reconnect":data?.state??"disconnected"});};

  const syncAvailable=process.env.KATALU_BLING_SYNC_ENABLED==="true";
  if(request.method==="GET"){
   const current=await state();
   if(!allowed||!syncAvailable)return current;
   const {data:settings,error:settingsError}=await db.from("bling_sync_settings")
    .select("enabled,order_contact_id,last_success_at,last_error,generation").eq("store_id",shop).maybeSingle();
   if(settingsError)throw Error("BLING_SYNC_SETTINGS");
   const {data:connection,error:connectionError}=await db.from("bling_connections")
    .select("generation").eq("store_id",shop).maybeSingle();
   if(connectionError)throw Error("BLING_SYNC_SETTINGS");
   const {count,error:queueError}=await db.from("bling_order_exports").select("order_id",{head:true,count:"exact"})
    .eq("store_id",shop).in("state",["review","sending"]);
   if(queueError)throw Error("BLING_SYNC_SETTINGS");
   const active=settings&&settings.generation===connection?.generation?settings:null;
   return reply(200,{...await current.json(),syncAvailable,sync:active&&{
    enabled:active.enabled,contact:active.order_contact_id,lastSuccess:active.last_success_at,lastError:active.last_error,
   },ordersToReview:count??0});
  }

  const reader=request.body?.getReader();if(!reader)return reply(400,{message:"Solicitação inválida."});
  let size=0;const chunks:Uint8Array[]=[];for(;;){const part=await reader.read();if(part.done)break;size+=part.value.length;if(size>4096){await reader.cancel();return reply(413,{message:"Solicitação inválida."});}chunks.push(part.value);}
  const parsed=input.safeParse(JSON.parse(Buffer.concat(chunks).toString("utf8")));if(!parsed.success)return reply(400,{message:"Solicitação inválida."});
  const v=parsed.data;
  if(v.op==="disconnect"){
   const {error}=await db.from("bling_connections").update({state:"disconnected",encrypted_access:null,encrypted_refresh:null,generation:crypto.randomUUID(),refresh_started_at:null}).eq("store_id",shop);
   if(error)throw error;await db.from("bling_oauth_states").delete().eq("store_id",shop);
   return state();
  }
  if(!allowed)return reply(403,{message:"Bling ainda indisponível."});

  if(v.op==="sync-settings"){
   if(!syncAvailable)return reply(404,{message:"Sincronização ainda indisponível."});
   const {data,error}=await db.from("bling_connections").select("generation").eq("store_id",shop).eq("state","connected").maybeSingle();
   if(error||!data)throw Error("BLING_RECONNECT");
   const {data:previous,error:previousError}=await db.from("bling_sync_settings")
    .select("generation,enabled_at,order_contact_id").eq("store_id",shop).maybeSingle();
   if(previousError)throw Error("BLING_SYNC_SETTINGS");
   const enabledAt=previous&&previous.generation===data.generation
    ?previous.enabled_at:new Date().toISOString();
   const saved=await db.from("bling_sync_settings").upsert({
    store_id:shop,generation:data.generation,enabled:v.enabled,order_contact_id:v.contact,enabled_at:enabledAt,
    next_run_at:new Date().toISOString(),
    ...(previous?.generation!==data.generation?{link_cursor:"",last_success_at:null,last_error:null}:{}),
   });
   if(saved.error)throw Error("BLING_SYNC_SETTINGS");
   if(previous&&previous.generation!==data.generation){
    const orphaned=await db.from("bling_order_exports").update({
     state:"review",error_code:"connection_changed",updated_at:new Date().toISOString(),
    }).eq("store_id",shop).neq("generation",data.generation).eq("state","pending");
    if(orphaned.error)throw Error("BLING_SYNC_SETTINGS");
   }
   return reply(200,{saved:true});
  }
  if(v.op==="connect"){
   const retryAt=await oauthBackoff(db);
   if(retryAt)return reply(429,{message:"O Bling limitou a autorização. Aguarde o horário informado no painel.",retryAt});
   const {data:existing,error:existingError}=await db.from("bling_connections").select("state").eq("store_id",shop).maybeSingle();
   if(existingError)throw existingError;
   if(existing?.state==="connected")return reply(409,{message:"Desconecte a conta antes de conectar outra."});
   const nonce=randomState(),digest=stateDigest(nonce),generation=crypto.randomUUID();
   const {error:claimError}=await db.from("bling_connections").upsert({store_id:shop,generation,state:"connecting",encrypted_access:null,encrypted_refresh:null,expires_at:null,refresh_started_at:null,request_until:null},{onConflict:"store_id"});if(claimError)throw claimError;
   await db.from("bling_oauth_states").delete().eq("store_id",shop);
   const {error}=await db.from("bling_oauth_states").insert({digest,store_id:shop,actor_id:actor,generation,expires_at:new Date(Date.now()+10*60000).toISOString()});
   if(error)throw error;return reply(200,{url:blingAuthorize(config().id,nonce)},{"Set-Cookie":cookie(digest,600)});
  }
  if(v.op==="preview"){
   const conn=await accessToken(db,shop);
   let items;try{items=await blingProducts(conn.access,v.page);}catch(e){
    if(e instanceof Error&&e.message==="BLING_RECONNECT")await db.from("bling_connections").update({state:"reconnect"}).eq("store_id",shop).eq("generation",conn.generation);
    throw e;
   }
   const {data:current}=await db.from("bling_connections").select("generation,state").eq("store_id",shop).single();
   if(!current||current.generation!==conn.generation||current.state!=="connected")throw Error("BLING_RECONNECT");
   await db.from("bling_import_previews").delete().eq("store_id",shop).lt("expires_at",new Date().toISOString());
   const {data,error}=await db.from("bling_import_previews").insert({store_id:shop,generation:conn.generation,items}).select("id").single();
   if(error){
    console.warn("Bling product preview storage failed",{code:error.code});
    throw Error("BLING_PREVIEW_STORAGE");
   }
   return reply(200,{preview:data.id,items,page:v.page,hasMore:items.length===50});
  }
  if(v.op==="link"){
   if(!syncAvailable)return reply(404,{message:"Sincronização ainda indisponível."});
   const linked=await rpc(db,"bling_link_preview_skus",{shop,actor,preview_id:v.preview,external_ids:v.products});
   return reply(200,{linked});
  }
  const results=await rpc(db,"bling_import_simple",{shop,actor,preview_id:v.preview,external_ids:v.products});
  return reply(200,{results});
 }catch(e){const messages:Record<string,string>={BLING_LIMIT:"Limite temporário do Bling. Aguarde e tente novamente.",BLING_RECONNECT:"Conexão precisa ser renovada. Desconecte e autorize novamente.",BLING_PREVIEW:"Prévia expirada. Consulte novamente.",BLING_PRODUCT:"O Bling retornou um produto fora do formato aceito pelo piloto.",BLING_PRODUCTS_SCOPE:"O Bling não autorizou a leitura dos produtos. Confira a permissão de Produtos no aplicativo Bling e reconecte a conta.",BLING_PROVIDER:"A consulta de produtos ao Bling falhou. Tente novamente em instantes.",BLING_PREVIEW_STORAGE:"A Katálu não conseguiu salvar a prévia dos produtos. Tente novamente.",BLING_TOKEN_STORAGE:"A Katálu não conseguiu ler a credencial salva do Bling. Desconecte e autorize novamente.",BLING_SYNC_SETTINGS:"Não foi possível salvar ou consultar a configuração do Bling."};return reply(409,{message:e instanceof Error?messages[e.message]??"Operação Bling em conciliação.": "Operação indisponível."});}
}
