import {adminDb,asaasEnvironment} from "../../../lib/asaas.server.ts";
import {assertBillingEnvironment} from "../billing-environment.server.ts";
import {decodeSelection} from "./selection.ts";
import {preparePersonalizedQuote} from "./quote.server.ts";
const reply=(status:number,body:object)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
export async function trialAction(request:Request){
  if(process.env.ENABLE_PERSONALIZED_TRIAL!=="true"||process.env.ENABLE_PERSONALIZED_BILLING!=="true")
    return reply(404,{message:"Cortesia indisponível."});
  try{
    if(asaasEnvironment()!=="sandbox")return reply(403,{message:"Homologação indisponível."});
    const token=request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];
    if(!token)return reply(401,{message:"Entre na sua conta."});
    const db=adminDb();await assertBillingEnvironment(db,"sandbox");
    const {data:auth,error}=await db.auth.getUser(token);
    if(error||!auth.user?.email_confirmed_at)return reply(401,{message:"Confirme sua conta."});
    const body=await request.json().catch(()=>null);
    if(!body||typeof body!=="object"||Array.isArray(body)||Object.keys(body).some(k=>!["action","selection","priceVersion","expectedTotalCents","confirmed"].includes(k))
      ||!["start","upgrade"].includes(body.action)||body.confirmed!==true)return reply(400,{message:"Confirme sua escolha."});
    const selection=decodeSelection(body.selection);
    if(!selection||selection.videoHospedagem!==undefined)return reply(400,{message:"Escolha um plano base sem adicionais."});
    const {quote,plan}=preparePersonalizedQuote(selection);
    if(body.priceVersion!==quote.priceTableVersion||body.expectedTotalCents!==quote.total)
      return reply(409,{message:"Preço atualizado. Confira a seleção."});
    const {data:store,error:shopError}=await db.from("stores").select("id,sales_mode,onboarding_step,suspended_at").eq("owner_id",auth.user.id).maybeSingle();
    if(shopError)throw shopError;
    if(!store||store.suspended_at||store.onboarding_step<6||store.sales_mode!==plan.sales_mode)return reply(409,{message:"Conclua a configuração da modalidade escolhida."});
    const {data,error:rpcError}=await db.rpc(body.action==="start"?"start_personalized_trial":"upgrade_personalized_trial",
      {shop:store.id,actor:auth.user.id,quote:plan});
    if(rpcError)return reply(409,{message:body.action==="start"?"Cortesia indisponível para esta conta.":"Somente aumento dos limites durante a cortesia, sem vínculo financeiro iniciado."});
    return reply(200,{trial:data});
  }catch{return reply(503,{message:"Não foi possível confirmar a cortesia."});}
}
