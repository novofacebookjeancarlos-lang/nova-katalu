import { adminDb, asaasEnvironment } from "../../../lib/asaas.server.ts";
import { assertBillingEnvironment } from "../billing-environment.server.ts";
import { saoPauloDate } from "../access-status.ts";
import { loadPersonalizedInvoice } from "./checkout.server.ts";
import { videoViewEstimate } from "./stream-adapter.server.ts";
import type { BaseTerms,VideoTerms } from "./quote.server.ts";
import type { ContractSummary,PersonalizedAccount } from "./account-contracts.ts";
const reply=(status:number,data:object)=>Response.json(data,{status,headers:{"Cache-Control":"no-store"}});
type Terms = (BaseTerms|VideoTerms)&{id:string;contract_id:string};
type State = {contract_id:string;active_terms_id:string|null;pending_terms_id:string|null};
const termFields="id,contract_id,kind,price_table_version,sales_mode,max_products,max_photos_per_product,max_videos,max_views_per_cycle,base_cents,product_cents,photo_cents,rounding_cents,video_hosting_cents,video_views_cents,monthly_cents";
export async function personalizedAccount(request:Request) {
  if(process.env.ENABLE_PERSONALIZED_BILLING!=="true")return reply(404,{message:"Planos personalizados indisponíveis."});
  try{
    if(asaasEnvironment()!=="sandbox")return reply(403,{message:"Homologação indisponível."});
    const token=request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];
    if(!token)return reply(401,{message:"Entre na sua conta."});
    const db=adminDb();await assertBillingEnvironment(db,"sandbox");
    const {data:auth,error:authError}=await db.auth.getUser(token);
    if(authError||!auth.user)return reply(401,{message:"Entre na sua conta."});
    const {data:store,error:storeError}=await db.from("stores").select("id,onboarding_step,suspended_at").eq("owner_id",auth.user.id).maybeSingle();
    if(storeError)throw storeError;
    if(!store)return reply(404,{message:"Loja não localizada."});
    const [subs,states,terms,counts,photos,cycle,legacy]=await Promise.all([
      db.from("subscriptions").select("id,kind,status,monthly_cents,paid_until,renewal_due_on,grace_until,provider_id,provider_environment,cancel_at_period_end,creating_since")
        .eq("store_id",store.id).in("kind",["plan","video"]),
      db.from("personalized_contract_state").select("contract_id,active_terms_id,pending_terms_id").eq("store_id",store.id),
      db.from("personalized_contract_terms").select(termFields).eq("store_id",store.id),
      db.from("personalized_usage_counters").select("product_count,video_slots,initialized_at").eq("store_id",store.id).maybeSingle(),
      db.from("personalized_product_photo_usage").select("photo_count").eq("store_id",store.id).order("photo_count",{ascending:false}).limit(1),
      db.from("personalized_video_cycles").select("official_delivered_seconds,estimated_views,official_synced_at").eq("store_id",store.id)
        .lte("period_start",saoPauloDate()).gte("period_end",saoPauloDate()).order("period_start",{ascending:false}).limit(1),
      db.from("legacy_lifetime_grants").select("store_id").eq("store_id",store.id).is("revoked_at",null).maybeSingle(),
    ]);
    if([subs,states,terms,counts,photos,cycle,legacy].some(x=>x.error))throw Error("Consulta incompleta.");
    const stateMap=new Map(((states.data??[]) as State[]).map(x=>[x.contract_id,x]));
    const termMap=new Map(((terms.data??[]) as Terms[]).map(x=>[x.id,x]));
    const linked=(subs.data??[]).filter(s=>stateMap.has(s.id)&&s.provider_environment==="sandbox");
    const params=new URL(request.url).searchParams;
    if(params.has("payment")){
      const payment=params.get("payment");
      if(!payment||!/^pay_[A-Za-z0-9_]+$/.test(payment))return reply(400,{message:"Cobrança inválida."});
      if(!linked.length)return reply(404,{message:"Contrato não localizado."});
      const {data,error}=await db.from("billing_charges").select("status").eq("store_id",store.id)
        .in("entitlement_id",linked.map(x=>x.id)).eq("provider_payment_id",payment).maybeSingle();
      if(error)throw error;
      return reply(200,{status:data?.status??"pending"});
    }
    if(params.has("invoice")){
      const item=linked.find(x=>x.kind===params.get("invoice")&&x.status!=="canceled"&&!x.cancel_at_period_end);
      if(!item?.provider_id)return reply(409,{message:"Contrato sem cobrança vinculada."});
      return reply(200,{pix:await loadPersonalizedInvoice(item.provider_id,item.monthly_cents)});
    }
    const contracts:ContractSummary[]=linked.filter(x=>x.kind==="plan"||x.status!=="canceled").map(s=>{
      const st=stateMap.get(s.id)!;
      return {kind:s.kind as "plan"|"video",status:s.status,monthlyCents:s.monthly_cents,paidUntil:s.paid_until,
        renewalDue:s.renewal_due_on,graceUntil:s.grace_until,hasProvider:!!s.provider_id,cancelAtPeriodEnd:s.cancel_at_period_end,
        active:st.active_terms_id?termMap.get(st.active_terms_id)??null:null,pending:st.pending_terms_id?termMap.get(st.pending_terms_id)??null:null};
    });
    const base=subs.data?.find(x=>x.kind==="plan");
    const current=cycle.data?.[0];
    let trial:PersonalizedAccount["trial"]=null,trialAvailable=false;
    if(process.env.ENABLE_PERSONALIZED_TRIAL==="true"){
      const [record,campaign,used,access]=await Promise.all([
        db.from("personalized_trials").select("started_at,ends_at,first_due_on,revoked_at").eq("store_id",store.id).maybeSingle(),
        db.from("personalized_trial_campaign").select("enabled,max_grants,eligible_from").eq("singleton",true).single(),
        db.from("personalized_trials").select("store_id",{count:"exact",head:true}),
        db.rpc("personalized_trial_access",{shop:store.id}),
      ]);
      if([record,campaign,used,access].some(x=>x.error))throw Error("Cortesia em conciliação.");
      if(record.data)trial={startedAt:record.data.started_at,endsAt:record.data.ends_at,firstDueOn:record.data.first_due_on,
        active:access.data===true,revoked:!!record.data.revoked_at};
      trialAvailable=!trial&&!legacy.data&&!store.suspended_at&&store.onboarding_step>=6&&(!base||(base.status==="pending"&&!base.provider_id&&!base.paid_until&&!base.creating_since))&&!!campaign.data?.enabled&&used.count!==null&&used.count<campaign.data.max_grants&&
        Date.parse(auth.user.created_at)>=Date.parse(campaign.data.eligible_from);
    }
    const overview:PersonalizedAccount={contracts,trial,trialAvailable,canStart:!store.suspended_at&&store.onboarding_step>=6&&!legacy.data&&
      (!base||(base.status==="pending"&&!base.paid_until&&(!base.provider_id||stateMap.has(base.id)))),
      videoEnabled:process.env.ENABLE_PERSONALIZED_VIDEO_BILLING==="true",legacyLifetime:!!legacy.data,
      usage:{initialized:!!counts.data?.initialized_at,products:counts.data?.product_count??0,maxPhotosOnProduct:photos.data?.[0]?.photo_count??0,
        videos:counts.data?.video_slots??0,views:current?(current.official_synced_at?videoViewEstimate(Number(current.official_delivered_seconds)):Number(current.estimated_views)):null}};
    return reply(200,overview);
  }catch{return reply(503,{message:"Não foi possível consultar o plano personalizado."});}
}
