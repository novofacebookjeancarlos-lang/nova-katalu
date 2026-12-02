import type {SupabaseClient} from "@supabase/supabase-js";
import {mediaStore} from "../../lib/r2.server";
import {matchesImageSignature,maxImageBytes} from "../../lib/image-types";
export async function publishGeneratedImage(db:SupabaseClient,shop:string,actor:string,id:string,target:string){
 const {data:turn,error}=await db.from("ai_turns").select("purpose,image_key,applied_at,applied_id").eq("store_id",shop).eq("actor_id",actor).eq("id",id).eq("mode","studio").eq("state","complete").maybeSingle();
 const key="vitrina-ai/"+shop+"/"+id+".webp";
 if(error||!turn||turn.image_key!==key)throw Error("AI_NOT_FOUND");
 if(turn.applied_at&&turn.applied_id!==target)throw Error("AI_CONFLICT");
 const [cfg,pilot,wallet]=await Promise.all([db.from("ai_config").select("enabled,pilot_only").eq("singleton",true).single(),db.from("ai_pilot_stores").select("store_id").eq("store_id",shop).maybeSingle(),db.from("ai_wallets").select("blocked_at").eq("store_id",shop).maybeSingle()]);
 if(cfg.error||pilot.error||wallet.error||!cfg.data.enabled||cfg.data.pilot_only&&!pilot.data||wallet.data?.blocked_at)throw Error("AI_DISABLED");
 if(turn.purpose==="banner"){if(target!==shop)throw Error("AI_INPUT");}
 else if(turn.purpose==="category"||turn.purpose==="product"){
  const {data,error}=await db.from(turn.purpose==="category"?"categories":"products").select("id").eq("store_id",shop).eq("id",target).maybeSingle();if(error||!data)throw Error("AI_NOT_FOUND");
 }else throw Error("AI_INPUT");
 if(!turn.applied_at){
  const storage=mediaStore();if(!storage)throw Error("AI_STORAGE");
  const source=await storage(key);
  if(!source.ok||source.headers.get("content-type")!=="image/webp")throw Error("AI_STORAGE");
  const bytes=new Uint8Array(await source.arrayBuffer());
  if(bytes.length>maxImageBytes||!matchesImageSignature("image/webp",bytes))throw Error("AI_STORAGE");
  // Public copy is distinct from private history. Never expose the private key.
  const publicKey="vitrina-media/"+shop+"/product/"+id+".webp";
  const saved=await storage(publicKey,{method:"PUT",body:bytes,headers:{"Content-Type":"image/webp","Cache-Control":"public, max-age=31536000, immutable"}});
  if(!saved.ok)throw Error("AI_STORAGE");
 }
 const {error:applyError}=await db.rpc("ai_apply_image",{shop,actor,req:id,target});
 if(applyError)throw Error(applyError.message);
}
