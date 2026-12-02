import {adminDb} from "../../lib/asaas.server";
import {publicDb} from "../../lib/supabase";
import {adminSchema,type AIControlState} from "./control-contracts";
const respond=(data:object,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
const models=()=>({text_model:process.env.KATALU_AI_TEXT_MODEL||"gpt-6-luna",image_model:process.env.KATALU_AI_IMAGE_MODEL||"gpt-image-2.5-sunburst"});
export async function aiControl(request:Request,body:unknown){
 const parsed=adminSchema.safeParse(body);if(!parsed.success)return respond({message:"Configuração inválida."},400);
 const token=request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];
 const scoped=token?publicDb(token):null;if(!scoped||!token)return respond({message:"Acesso não autorizado."},403);
 const {data:{user},error}=await scoped.auth.getUser(token);
 const role=await scoped.rpc("is_platform_admin");
 if(error||!user?.email_confirmed_at||role.error||role.data!==true)return respond({message:"Acesso não autorizado."},403);
 const db=adminDb(),input=parsed.data;
 if(input.op==="control_probe"){
  if(!process.env.OPENAI_API_KEY)return respond({message:"Chave OpenAI não configurada."},409);
  const result=await Promise.all(Object.values(models()).map(async model=>{
   try{const r=await fetch("https://api.openai.com/v1/models/"+encodeURIComponent(model),{headers:{Authorization:"Bearer "+process.env.OPENAI_API_KEY},signal:AbortSignal.timeout(10000)});return {model,available:r.ok,status:r.status};}catch{return {model,available:false,status:0};}
  }));
  return respond({models:result});
 }
 if(input.op==="control_save"||input.op==="control_pilot"){
  const {error}=await db.rpc("ai_save_config",{actor:user.id,settings:input.op==="control_save"?input.settings:{},pilot_shop:input.op==="control_pilot"?input.shop:null,pilot_action:input.op==="control_pilot"?input.action:"none"});
  if(error)return respond({message:"Não foi possível salvar a configuração de IA."},409);
 }
 const filter=input.op==="control_state"?{start_on:input.start_on??null,end_on:input.end_on??null,filter_shop:input.shop??null}:{start_on:null,end_on:null,filter_shop:null};
 if(filter.start_on&&filter.end_on&&filter.start_on>filter.end_on)return respond({message:"Período inválido."},400);
 const [cfg,pilots,report]=await Promise.all([
  db.from("ai_config").select("enabled,paid_enabled,topups_enabled,pilot_only,weekly_images,weekly_text,daily_global_limit,daily_image_limit,minimum_topup_cents,text_cents,image_cents,metered_enabled,weekly_credits,fx_milli,markup_milli,rates").eq("singleton",true).single(),
  db.from("ai_pilot_stores").select("store_id").limit(500),
  db.rpc("ai_financial_report",filter)
 ]);
 if(cfg.error||pilots.error||report.error)return respond({message:"Configuração de IA indisponível. Confira as migrações."},503);
 const result:AIControlState={summary:report.data.summary,ranking:report.data.ranking,settings:cfg.data,configured:!!process.env.OPENAI_API_KEY,worker_enabled:process.env.KATALU_AI_ENABLED==="true",...models(),pilots:pilots.data??[],turns:report.data.turns??[],topups:report.data.topups??[]};
 return respond(result);
}
