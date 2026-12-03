import {createHmac} from "node:crypto";
import {adminDb} from "../../../lib/asaas.server.ts";
import {assertBillingEnvironment} from "../billing-environment.server.ts";
import {streamEnabled,streamConfig,streamProvider} from "./stream-config.server.ts";
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const valid=(x:unknown):x is string=>typeof x==="string"&&uuid.test(x);
const response=(data:object,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"no-store"}});
const cover=()=>response({coverOnly:true});
function keys(request:Request,session:string){
  const secret=process.env.PERSONALIZED_VIDEO_SESSION_SECRET??"";
  const ip=request.headers.get("cf-connecting-ip");
  if(secret.length<32||!ip||ip.length>64||!valid(session))throw Error("Sessão indisponível.");
  const hash=(x:string)=>createHmac("sha256",secret).update(x).digest("hex");
  return {session_key:hash("session:"+session),ip_key:hash("ip:"+ip)};
}
async function videoForProduct(db:ReturnType<typeof adminDb>,product:string){
  const {data:p,error}=await db.from("products").select("store_id,visible").eq("id",product).maybeSingle();
  if(error)throw error;
  if(!p?.visible)return null;
  const {data:store,error:storeError}=await db.from("stores").select("id,published,onboarding_step,suspended_at").eq("id",p.store_id).maybeSingle();
  if(storeError)throw storeError;
  if(!store?.published||store.suspended_at||store.onboarding_step!==7)return null;
  const {data:video,error:videoError}=await db.from("personalized_videos").select("id").eq("store_id",store.id).eq("product_id",product)
    .eq("status","ready").order("created_at",{ascending:true}).limit(1).maybeSingle();
  if(videoError)throw videoError;
  return video?{shop:store.id,id:video.id}:null;
}
export async function publicVideo(request:Request){
  try{
    if(!streamEnabled())return cover();
    const db=adminDb();await assertBillingEnvironment(db,"sandbox");
    if(request.method==="GET"){
      const product=new URL(request.url).searchParams.get("product");
      if(!valid(product))return cover();
      return response({available:!!await videoForProduct(db,product)});
    }
    if(request.method!=="POST")return cover();
    const origin=request.headers.get("origin");
    if(origin&&origin!==new URL(request.url).origin)return cover();
    const body=await request.json().catch(()=>null);
    if(!body||!valid(body.session))return cover();
    const identity=keys(request,body.session);
    if(body.action==="view"&&valid(body.grantId)){
      const {data,error}=await db.rpc("record_personalized_view",{grant_id:body.grantId,...identity});
      return response({recorded:!error&&data===true});
    }
    if(body.action!=="play"||!valid(body.product))return cover();
    const video=await videoForProduct(db,body.product);
    if(!video)return cover();
    const {data,error}=await db.rpc("reserve_personalized_playback",{shop:video.shop,video:video.id,...identity});
    if(error||!data||data.coverOnly!==false||typeof data.uid!=="string"||!valid(data.grantId))return cover();
    const until=Date.parse(data.expiresAt);
    const token=await streamProvider().playbackToken(data.uid,Date.now(),until);
    const config=streamConfig();
    const url=new URL("https://"+config.host+"/"+token.token+"/iframe");
    url.searchParams.set("autoplay","true");url.searchParams.set("muted","true");url.searchParams.set("loop","true");
    url.searchParams.set("controls","false");
    return response({coverOnly:false,embedUrl:url.href,grantId:data.grantId,expires:token.expires});
  }catch{return cover();}
}
