import { adminDb, asaas, asaasEnvironment, type Charge } from "../../../lib/asaas.server.ts";
import { assertBillingEnvironment } from "../billing-environment.server.ts";
import { getOrCreateAsaasCustomer } from "../asaas-customer.server.ts";
import { validBillingIdentity } from "../billing-document.ts";
import { ensureUpgradeProvider, type ProviderContract } from "../upgrade-provider.server.ts";
import { loadPixPayment } from "../pix-payment.server.ts";
import { findRenewalInvoice } from "../plan-account.ts";
import { preparePersonalizedQuote, type BaseTerms, type VideoTerms } from "./quote.server.ts";
import { decodeSelection } from "./selection.ts";
import { pricingConfig } from "./pricing.config.ts";

const reply=(status:number,data:object)=>Response.json(data,{status,headers:{"Cache-Control":"no-store"}});
type Db=ReturnType<typeof adminDb>;
const fields="id,store_id,kind,monthly_cents,customer_ref,provider_id,creating_since,provider_environment,first_due_on,status,cancel_at_period_end";
async function readContract(db:Db,shop:string,contract:string) {
  const {data,error}=await db.from("subscriptions").select(fields).eq("id",contract).eq("store_id",shop).single();
  if(error||!data)throw Error("Contrato não localizado.");
  return data as ProviderContract;
}
async function reserve(db:Db,shop:string,actor:string,quote:BaseTerms|VideoTerms){
  const {data,error}=await db.rpc("reserve_personalized_initial",{shop,actor,quote});
  if(error||typeof data!=="string")throw Error("Reserva indisponível.");
  return data;
}
async function ensureProvider(db:Db,contract:ProviderContract){
  if(contract.provider_environment!=="sandbox")throw Error("Ambiente inválido.");
  const match=()=>db.from("subscriptions").update({creating_since:new Date().toISOString()})
    .eq("id",contract.id).eq("store_id",contract.store_id).eq("provider_environment","sandbox")
    .eq("kind",contract.kind).eq("monthly_cents",contract.monthly_cents).eq("status","pending")
    .eq("cancel_at_period_end",false).is("provider_id",null).is("creating_since",null);
  return ensureUpgradeProvider(contract,{
    request:asaas,
    claim:async()=>{
      const {data,error}=await match().select("id").maybeSingle();
      if(error)throw error;
      return !!data;
    },
    bind:async(id)=>{
      const {error}=await db.from("subscriptions").update({provider_id:id,creating_since:null})
        .eq("id",contract.id).eq("store_id",contract.store_id).eq("kind",contract.kind)
        .eq("provider_environment","sandbox").eq("monthly_cents",contract.monthly_cents)
        .eq("status","pending").is("provider_id",null);
      if(error)throw error;
      if((await readContract(db,contract.store_id,contract.id)).provider_id!==id)
        throw Error("Vínculo em conciliação.");
    },
  });
}
export async function loadPersonalizedInvoice(provider:string,cents:number) {
  const all:Charge[]=[];
  for(let offset=0;offset<500;offset+=100){
    const page=await asaas<{data:Charge[];hasMore:boolean}>(`/subscriptions/${encodeURIComponent(provider)}/payments?limit=100&offset=${offset}`);
    if(!Array.isArray(page.data)||typeof page.hasMore!=="boolean"||(page.hasMore&&!page.data.length)||
      page.data.some(x=>x.subscription!==provider))throw Error("Cobranças em conciliação.");
    all.push(...page.data);
    if(!page.hasMore){
      const charge=findRenewalInvoice(all);
      return charge?loadPixPayment(charge.id,provider,cents):null;
    }
  }
  throw Error("Paginação inconclusiva.");
}

/** Contratação inicial, somente em Sandbox e quando ambas as flags explícitas estiverem habilitadas. */
export async function personalizedCheckout(request:Request){
  if(process.env.ENABLE_PERSONALIZED_BILLING!=="true")return reply(404,{message:"Contratação personalizada indisponível."});
  try{
    if(asaasEnvironment()!=="sandbox")return reply(403,{message:"Contratação personalizada somente em homologação."});
    const token=request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];
    if(!token)return reply(401,{message:"Entre na sua conta."});
    const db=adminDb();
    await assertBillingEnvironment(db,"sandbox");
    const {data:auth,error:authError}=await db.auth.getUser(token);
    if(authError||!auth.user?.email||!auth.user.email_confirmed_at)return reply(401,{message:"Confirme sua conta."});
    const body=await request.json().catch(()=>null);
    if(!body||typeof body!=="object"||Array.isArray(body)||Object.keys(body).some(k=>!["action","selection","priceVersion","expectedTotalCents","billingName","cpfCnpj","confirmed"].includes(k)))
      return reply(400,{message:"Solicitação inválida."});
    const converting=body.action==="convertTrial";
    if(body.action!==undefined&&!converting)return reply(400,{message:"Ação inválida."});
    const selection=decodeSelection(body.selection);
    if((!selection&&!converting)||body.confirmed!==true||typeof body.billingName!=="string"||typeof body.cpfCnpj!=="string")
      return reply(400,{message:"Confira a seleção e os dados de pagamento."});
    const identity={name:body.billingName,cpfCnpj:body.cpfCnpj,email:auth.user.email};
    if(!validBillingIdentity(identity))return reply(400,{message:"Dados de faturamento inválidos."});
    const prepared=selection?preparePersonalizedQuote(selection):null;
    if(!converting&&(!prepared||body.priceVersion!==pricingConfig.version||body.expectedTotalCents!==prepared.quote.total))
      return reply(409,{message:"Preço atualizado. Confira o resumo e confirme novamente."});
    const video=converting?null:prepared?.video;
    if(video&&process.env.ENABLE_PERSONALIZED_VIDEO_BILLING!=="true")
      return reply(409,{message:"Contratação de vídeo ainda indisponível."});
    const {data:store,error}=await db.from("stores").select("id,sales_mode,onboarding_step,suspended_at")
      .eq("owner_id",auth.user.id).maybeSingle();
    if(error)throw error;
    if(!store||store.suspended_at||store.onboarding_step<6||(!converting&&store.sales_mode!==prepared?.plan.sales_mode))
      return reply(409,{message:"Conclua a pré-configuração na modalidade selecionada."});
    let baseId:string;
    if(converting){
      if(process.env.ENABLE_PERSONALIZED_TRIAL!=="true"||!Number.isSafeInteger(body.expectedTotalCents)||body.expectedTotalCents<=0)return reply(409,{message:"Conversão indisponível."});
      const {data,error}=await db.rpc("prepare_personalized_trial_conversion",{shop:store.id,actor:auth.user.id,expected_cents:body.expectedTotalCents});
      if(error||typeof data!=="string")return reply(409,{message:"Confirme a mensalidade original após o fim da cortesia."});
      baseId=data;
    }else{
    if(process.env.ENABLE_PERSONALIZED_TRIAL==="true"){
      const {data:trial,error:trialError}=await db.from("personalized_trials").select("ends_at,revoked_at").eq("store_id",store.id).maybeSingle();
      if(trialError)throw trialError;
      if(trial?.revoked_at)return reply(409,{message:"Cortesia revogada. Consulte o suporte."});
      if(trial)return reply(409,{message:"Utilize a conversão da cortesia para pagar o valor contratado."});
    }
    if(!prepared)return reply(400,{message:"Seleção inválida."});
    baseId=await reserve(db,store.id,auth.user.id,prepared.plan);
    }
    await getOrCreateAsaasCustomer(db,store.id,identity);
    const contracts=[await readContract(db,store.id,baseId)];
    if(video){
      const videoId=await reserve(db,store.id,auth.user.id,video);
      contracts.push(await readContract(db,store.id,videoId));
    }
    const invoices=[];
    for(const contract of contracts){
      const provider=await ensureProvider(db,contract);
      invoices.push({kind:contract.kind,monthlyCents:contract.monthly_cents,pix:await loadPersonalizedInvoice(provider,contract.monthly_cents)});
    }
    return reply(200,{invoices,quote:converting?null:prepared?.quote,message:"Confira cada cobrança separadamente. Nenhum acesso é liberado sem confirmação."});
  }catch{return reply(503,{message:"Contratação em conciliação. Consulte o contrato antes de tentar novamente."});}
}
