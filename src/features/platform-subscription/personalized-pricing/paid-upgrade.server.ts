import {planUsage} from "./usage.server.ts";
import {planUsageIssue} from "./usage.ts";
import type {SupabaseClient} from "@supabase/supabase-js";
import {asaas,asaasEnvironment,type Charge} from "../../../lib/asaas.server.ts";
import {decodeSelection} from "./selection.ts";
import {preparePersonalizedQuote} from "./quote.server.ts";
type Remote={id:string;customer:string;externalReference:string;status:string;cycle:string;billingType:string;value:number;nextDueDate:string};
type Local={id:string;provider_id:string;customer_ref:string;monthly_cents:number;provider_environment:string;status:string};
function validate(remote:Remote,local:Local,shop:string){
  if(remote.id!==local.provider_id||remote.customer!==local.customer_ref||remote.externalReference!=="vitrina-"+shop||
     remote.status!=="ACTIVE"||remote.cycle!=="MONTHLY"||remote.billingType!=="PIX"||
     !Number.isSafeInteger(Math.round(remote.value*100))||!/^\d{4}-\d{2}-\d{2}$/.test(remote.nextDueDate))throw Error("Assinatura precisa de conciliação.");
}
async function openInvoices(provider:string){
  for(let offset=0;offset<10000;offset+=100){
    const page=await asaas<{data:Charge[];hasMore:boolean}>(`/subscriptions/${provider}/payments?limit=100&offset=${offset}`);
    if(!Array.isArray(page.data)||typeof page.hasMore!=="boolean"||(page.hasMore&&!page.data.length)||page.data.some(c=>c.subscription!==provider))throw Error("Histórico incompleto.");
    if(page.data.some(c=>!["RECEIVED","CONFIRMED","RECEIVED_IN_CASH","REFUNDED","DELETED"].includes(c.status)))return true;
    if(!page.hasMore)return false;
  }
  throw Error("Histórico incompleto.");
}
export async function schedulePaidUpgrade(db:SupabaseClient,shop:string,actor:string,body:Record<string,unknown>){
  if(body.confirmed!==true)throw Error("Confirme o upgrade.");
  const selection=decodeSelection(body.selection);
  if(!selection||selection.videoHospedagem!==undefined)throw Error("Seleção inválida.");
  const {quote,plan}=preparePersonalizedQuote(selection);
  if(body.expectedTotalCents!==quote.total||body.priceVersion!==quote.priceTableVersion)throw Error("Preço atualizado.");
  const {data,error}=await db.from("subscriptions").select("id,provider_id,customer_ref,monthly_cents,provider_environment,status")
    .eq("store_id",shop).eq("kind","plan").single();
  if(error||!data?.provider_id||!/^sub_[a-zA-Z0-9_]+$/.test(data.provider_id)||!data.customer_ref||data.provider_environment!==asaasEnvironment()||data.status!=="active")throw Error("Assinatura indisponível.");
  const local=data as Local;
  const issue=planUsageIssue(await planUsage(db,shop),selection);
  if(issue)throw Error(issue);
  const {data:pending,error:pendingError}=await db.from("personalized_paid_upgrade_requests").select("id,effective_on,status")
    .eq("contract_id",local.id).eq("store_id",shop).neq("status","applied").maybeSingle();
  if(pendingError)throw pendingError;
  const path="/subscriptions/"+local.provider_id;
  const remote=await asaas<Remote>(path);validate(remote,local,shop);
  const before=Math.round(remote.value*100);
  if(before!==local.monthly_cents&&(!pending||before!==plan.monthly_cents))throw Error("Valor remoto divergente.");
  const due=pending?.effective_on??remote.nextDueDate;
  if(!pending&&await openInvoices(local.provider_id))throw Error("Regularize a mensalidade antes do upgrade.");
  const {data:reservation,error:reservationError}=await db.rpc("reserve_paid_plan_upgrade",{shop,actor,quote:plan,provider:local.provider_id,first_due:due,previous_cents:local.monthly_cents});
  if(reservationError?.message==="Limites inferiores ao consumo"){const issue=planUsageIssue(await planUsage(db,shop),selection);throw Error(issue??"PLAN_USAGE_CHANGED");}
  if(reservationError||typeof reservation!=="string")throw Error("Upgrade não permitido ou em conciliação.");
  if(before!==plan.monthly_cents){
    // Recheck after reservation. A timeout leaves the same request recoverable by GET.
    const current=await asaas<Remote>(path);validate(current,local,shop);
    if(Math.round(current.value*100)!==local.monthly_cents||current.nextDueDate!==due||await openInvoices(local.provider_id))
      throw Error("Recorrência em conciliação.");
    await asaas<Remote>(path,{method:"PUT",body:JSON.stringify({value:plan.monthly_cents/100,updatePendingPayments:false})});
  }
  const verified=await asaas<Remote>(path);validate(verified,local,shop);
  if(Math.round(verified.value*100)!==plan.monthly_cents)throw Error("Valor remoto não confirmado.");
  const {data:confirmed,error:confirmError}=await db.rpc("confirm_paid_plan_upgrade",{shop,request_id:reservation,provider:local.provider_id,verified_cents:plan.monthly_cents});
  if(confirmError||confirmed!==true)throw Error("Upgrade em conciliação.");
  return {scheduled:true,monthlyCents:plan.monthly_cents,effectiveOn:due};
}
export async function expectedPixCents(db:SupabaseClient,shop:string,contract:string,payment:string|undefined,due:string){
  if(!payment)throw Error("Cobrança inválida.");
  const {data,error}=await db.rpc("expected_personalized_pix_amount",{shop,contract,payment,due});
  if(error||!Number.isSafeInteger(data)||data<=0)throw Error("Valor em conciliação.");
  return data as number;
}
