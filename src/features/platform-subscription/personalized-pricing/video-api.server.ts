import {adminDb} from "../../../lib/asaas.server.ts";
import {assertBillingEnvironment} from "../billing-environment.server.ts";
import {streamEnabled,streamProvider} from "./stream-config.server.ts";
import {validateVideoDuration} from "./stream-adapter.server.ts";
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const validId=(v:unknown):v is string=>typeof v==="string"&&uuid.test(v);
const reply=(status:number,data:object)=>Response.json(data,{status,headers:{"Cache-Control":"no-store"}});
type Db=ReturnType<typeof adminDb>;
const fields="id,product_id,status,cloudflare_uid,duration_seconds,upload_expires_at,created_at";
async function context(request:Request){
  if(!streamEnabled())return null;
  const token=request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];
  if(!token)return null;
  const db=adminDb();await assertBillingEnvironment(db,"sandbox");
  const {data:auth,error}=await db.auth.getUser(token);
  if(error||!auth.user?.email_confirmed_at)return null;
  const {data:store,error:storeError}=await db.from("stores").select("id").eq("owner_id",auth.user.id).maybeSingle();
  if(storeError)throw storeError;
  return store?{db,store:store.id,actor:auth.user.id}:null;
}
async function load(db:Db,shop:string,id:string){
  const {data,error}=await db.from("personalized_videos").select(fields).eq("store_id",shop).eq("id",id).maybeSingle();
  if(error)throw error;
  return data;
}
function projection(row:{id:string;product_id:string|null;status:string;duration_seconds:number|null;created_at:string;upload_expires_at:string|null}){
  return {id:row.id,productId:row.product_id,status:row.status,duration:row.duration_seconds,createdAt:row.created_at,uploadExpiresAt:row.upload_expires_at};
}
export async function merchantVideos(request:Request) {
  try{
    if(!streamEnabled())return reply(404,{message:"Vídeos indisponíveis."});
    const ctx=await context(request);
    if(!ctx)return reply(401,{message:"Entre na sua conta."});
    const {db,store,actor}=ctx;
    if(request.method==="GET"){
      const product=new URL(request.url).searchParams.get("product");
      if(!validId(product))return reply(400,{message:"Produto inválido."});
      const {data,error}=await db.from("personalized_videos").select(fields)
        .eq("store_id",store).eq("product_id",product).neq("status","deleted").order("created_at",{ascending:false});
      if(error)throw error;
      return reply(200,{videos:(data??[]).map(projection)});
    }
    if(request.method!=="POST")return reply(405,{message:"Operação inválida."});
    const body=await request.json().catch(()=>null);
    if(!body||typeof body!=="object"||Array.isArray(body)||!validId(body.id))return reply(400,{message:"Operação inválida."});
    const stream=streamProvider();
    if(body.action==="reserve"){
      if(!validId(body.productId))return reply(400,{message:"Salve o produto antes de enviar."});
      try{validateVideoDuration(body.duration);}catch{return reply(400,{message:"O vídeo deve ter até 10 segundos."});}
      const {data,error}=await db.rpc("reserve_personalized_video",{shop:store,actor,product:body.productId,reservation:body.id});
      if(error||data!==body.id)return reply(409,{message:"Pacote indisponível, limite atingido ou reserva já iniciada."});
      const upload=await stream.reserveUpload(store,body.id,body.duration,Date.now());
      const {data:bound,error:bindError}=await db.from("personalized_videos").update({cloudflare_uid:upload.uid,upload_expires_at:upload.expiry})
        .eq("id",body.id).eq("store_id",store).eq("status","uploading").is("cloudflare_uid",null).select("id").maybeSingle();
      if(bindError||!bound)throw Error("Upload em conciliação.");
      return reply(200,{id:body.id,uploadURL:upload.uploadURL,expiresAt:upload.expiry});
    }
    const video=await load(db,store,body.id);
    if(!video)return reply(404,{message:"Vídeo não encontrado."});
    if(video.status==="deleted")return reply(200,{video:projection(video)});
    if(!video.cloudflare_uid)return reply(409,{message:"Reserva em conciliação. Não repita o upload."});
    if(body.action==="refresh"){
      if(video.status==="deleting"||video.status==="rejected")return reply(409,{message:"Exclusão pendente. Tente excluir novamente."});
      const result=await stream.inspect(video.cloudflare_uid,store,video.id);
      const next=result.status==="ready"?{status:"ready",duration_seconds:result.duration}:{status:result.status};
      const {error}=await db.from("personalized_videos").update({...next,updated_at:new Date().toISOString()})
        .eq("store_id",store).eq("id",video.id).eq("cloudflare_uid",video.cloudflare_uid)
        .in("status",["uploading","processing","ready"]);
      if(error)throw error;
      if(result.status==="rejected"){
        await stream.deleteVideo(video.cloudflare_uid);
        const {error:remove}=await db.rpc("mark_personalized_video_deleted",{shop:store,video:video.id,remote_uid:video.cloudflare_uid});
        if(remove)throw remove;
      }
      const updated=await load(db,store,video.id);
      return reply(200,{video:updated?projection(updated):null});
    }
    if(body.action==="delete"&&body.confirmed===true){
      // Conferência oficial de propriedade antes de exclusão remota.
      await stream.inspect(video.cloudflare_uid,store,video.id);
      const {error}=await db.from("personalized_videos").update({status:"deleting",updated_at:new Date().toISOString()})
        .eq("store_id",store).eq("id",video.id).neq("status","deleted");
      if(error)throw error;
      await stream.deleteVideo(video.cloudflare_uid);
      const {error:removed}=await db.rpc("mark_personalized_video_deleted",{shop:store,video:video.id,remote_uid:video.cloudflare_uid});
      if(removed)throw removed;
      return reply(200,{deleted:true});
    }
    return reply(400,{message:"Operação inválida."});
  }catch{return reply(503,{message:"Operação em conciliação. Consulte o vídeo antes de tentar novamente."});}
}
