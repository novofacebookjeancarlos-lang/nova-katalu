import type {SupabaseClient} from "@supabase/supabase-js";
import {decodeSelection} from "./selection.ts";
import {preparePersonalizedQuote} from "./quote.server.ts";
import type {BillingOverview} from "../plan-account.ts";
export async function unifiedPlanSummary(db:SupabaseClient,shop:string,actorCreated:string,canStart:boolean):Promise<NonNullable<BillingOverview["personalized"]>>{
  const [state,trial,campaign,usage,photos,upgrade,access]=await Promise.all([
    db.from("personalized_contract_state").select("active_terms_id,pending_terms_id").eq("store_id",shop).maybeSingle(),
    db.from("personalized_trials").select("ends_at,first_due_on,revoked_at,billing_ready_at").eq("store_id",shop).maybeSingle(),
    db.from("personalized_trial_campaign").select("enabled,eligible_from").eq("singleton",true).single(),
    db.from("personalized_usage_counters").select("product_count,initialized_at").eq("store_id",shop).maybeSingle(),
    db.from("personalized_product_photo_usage").select("photo_count").eq("store_id",shop).order("photo_count",{ascending:false}).limit(1),
    db.from("personalized_paid_upgrade_requests").select("terms_id,status,effective_on").eq("store_id",shop).neq("status","applied").maybeSingle(),
    db.rpc("personalized_billing_status",{shop}),
  ]);
  if([state,trial,campaign,usage,photos,upgrade,access].some(x=>x.error))throw Error("Plano em conciliação.");
  const id=state.data?.active_terms_id??(upgrade.data?null:state.data?.pending_terms_id);
  let terms:NonNullable<BillingOverview["personalized"]>["terms"]=null;
  if(id){
    const {data,error}=await db.from("personalized_contract_terms").select("sales_mode,max_products,max_photos_per_product,monthly_cents").eq("store_id",shop).eq("id",id).eq("kind","plan").single();
    if(error||!data)throw Error("Termos indisponíveis.");
    terms={mode:data.sales_mode,products:data.max_products,photos:data.max_photos_per_product,monthlyCents:data.monthly_cents};
  }
  let scheduled:NonNullable<BillingOverview['personalized']>['scheduled']=null;
  if(upgrade.data){const {data,error}=await db.from('personalized_contract_terms').select('sales_mode,max_products,max_photos_per_product,monthly_cents').eq('store_id',shop).eq('id',upgrade.data.terms_id).single();if(error||!data)throw Error('Upgrade em conciliação.');scheduled={mode:data.sales_mode,products:data.max_products,photos:data.max_photos_per_product,monthlyCents:data.monthly_cents,effectiveOn:upgrade.data.effective_on,status:upgrade.data.status};}
  return {terms,scheduled,accessState:access.data,trial:trial.data?{endsAt:trial.data.ends_at,firstDueOn:trial.data.first_due_on,active:access.data==="trial",billingReady:!!trial.data.billing_ready_at,revoked:!!trial.data.revoked_at}:null,
    canSelect:!terms&&canStart,trialAvailable:!terms&&canStart&&!!campaign.data?.enabled&&Date.parse(actorCreated)>=Date.parse(campaign.data.eligible_from),
    usage:usage.data?.initialized_at?{products:usage.data.product_count,photos:photos.data?.[0]?.photo_count??0}:null};
}
export async function confirmTrial(db:SupabaseClient,shop:string,actor:string,body:Record<string,unknown>){
  if(body.confirmed!==true)return null;
  const selection=decodeSelection(body.selection);
  if(!selection||selection.videoHospedagem!==undefined)return null;
  const {quote,plan}=preparePersonalizedQuote(selection);
  if(body.expectedTotalCents!==quote.total||body.priceVersion!==quote.priceTableVersion)return null;
  if(body.action==="selectPlan"){
    const {data:campaign,error}=await db.from("personalized_trial_campaign").select("enabled,eligible_from").eq("singleton",true).single();
    if(error||!campaign)throw Error("Campanha indisponível.");
    const {data:user,error:userError}=await db.auth.admin.getUserById(actor);
    if(userError||!user.user||(campaign.enabled&&Date.parse(user.user.created_at)>=Date.parse(campaign.eligible_from)))throw Error("Use a cortesia disponível.");
  }
  const {data,error}=await db.rpc(body.action==="upgradeTrial"?"upgrade_personalized_trial":body.action==="selectPlan"?"reserve_personalized_initial":"start_personalized_trial",{shop,actor,quote:plan});
  if(error)throw Error("Não foi possível confirmar a cortesia.");
  return data;
}
