import { centsFromAsaas } from "../platform-subscription/asaas-snapshot.ts";
import { billingControls } from "../platform-subscription/billing-durable-policy.ts";
import type { SupabaseClient } from "@supabase/supabase-js";
import { asaas,settle,type Charge } from "../../lib/asaas.server.ts";
import {getOrCreateAsaasCustomer} from "../platform-subscription/asaas-customer.server.ts";
import type {BillingIdentity} from "../platform-subscription/billing-document.ts";

type RemotePlan={id:string;customer:string;externalReference:string;cycle:string;billingType:string;value:number;status:string;nextDueDate:string};
type LocalPlan={id:string;provider_id:string|null;customer_ref:string|null;monthly_cents:number;first_due_on:string|null};
type TrialConfirmation={shop:string;actor:string;due:string;amount:number};
const liveDependencies={asaas,getCustomer:getOrCreateAsaasCustomer,settle};
type ProviderDependencies=typeof liveDependencies & {reserveSubscription?:(customer:string)=>Promise<boolean>};
export function planProviderPayload(shop:string,customer:string,cents:number,due:string){
  if(!/^cus_[a-zA-Z0-9_]+$/.test(customer)||!Number.isSafeInteger(cents)||cents<=0||!/^\d{4}-\d{2}-\d{2}$/.test(due))throw Error("Termos de recorrência inválidos.");
  return {customer,externalReference:"vitrina-"+shop,cycle:"MONTHLY",billingType:"PIX",value:cents/100,nextDueDate:due};
}
function verify(remote:RemotePlan,provider:string,shop:string,customer:string){
  if(remote.id!==provider||remote.customer!==customer||remote.externalReference!=="vitrina-"+shop||
     remote.cycle!=="MONTHLY"||remote.billingType!=="PIX"||remote.status!=="ACTIVE")
    throw Error("Recorrência em conciliação.");
}
async function reserveSubscription(db:SupabaseClient,shop:string,local:LocalPlan,customer:string){
  const {data:claim,error}=await db.from("subscriptions").update({creating_since:new Date().toISOString(),customer_ref:customer})
    .eq("id",local.id).eq("store_id",shop).eq("kind","plan").is("provider_id",null).is("creating_since",null)
    .eq("monthly_cents",local.monthly_cents).select("id").maybeSingle();
  if(error)throw error;
  return !!claim;
}

async function resolveProvider(db:SupabaseClient,shop:string,local:LocalPlan,customer:string,due:string,deps:ProviderDependencies) {
  let provider=local.provider_id;
  if(!provider){
    const reference="vitrina-"+shop;
    const found=await deps.asaas<{data:RemotePlan[];hasMore?:boolean}>(`/subscriptions?externalReference=${encodeURIComponent(reference)}&customer=${encodeURIComponent(customer)}&includeDeleted=true&limit=100`);
    const matching=found.data.filter(x=>x.externalReference===reference&&x.customer===customer);
    if(found.hasMore!==false||matching.length>1||matching.length!==found.data.length)throw Error("Busca incompleta ou assinaturas duplicadas no Asaas. Conciliação necessária.");
    provider=matching[0]?.id??null;
    if(!provider){
      if(!deps.reserveSubscription&&!billingControls().newContracts)throw Error("Novas contratações temporariamente indisponíveis.");
      const claim=deps.reserveSubscription
        ? await deps.reserveSubscription(customer)
        : await reserveSubscription(db,shop,local,customer);
      if(!claim)throw Error("A criação está em conciliação. Tente recuperar a cobrança mais tarde.");
      // A resposta incerta nunca libera a reserva; a próxima tentativa consulta externalReference.
      let created:RemotePlan;
      try{created=await deps.asaas<RemotePlan>("/subscriptions",{method:"POST",body:JSON.stringify(planProviderPayload(shop,customer,local.monthly_cents,due))});}
      catch(cause){
        if(cause instanceof Error&&/^Asaas respondeu HTTP (400|422)\.$/.test(cause.message)){
          await db.from("subscriptions").update({creating_since:null}).eq("id",local.id).eq("store_id",shop).is("provider_id",null);
        }
        throw cause;
      }
      provider=created.id;
    }
    if(!provider||!/^sub_[a-zA-Z0-9_]+$/.test(provider))throw Error("Assinatura inválida.");
    const remote=await deps.asaas<RemotePlan>("/subscriptions/"+provider);
    verify(remote,provider,shop,customer);
    if(centsFromAsaas(remote.value)!==local.monthly_cents)throw Error("Valor da recorrência divergente.");
    const {error}=await db.from("subscriptions").update({provider_id:provider,customer_ref:customer,creating_since:null})
      .eq("id",local.id).eq("store_id",shop).eq("kind","plan").is("provider_id",null);
    if(error)throw error;
    const {data:linked,error:readError}=await db.from("subscriptions").select("provider_id,customer_ref").eq("id",local.id).eq("store_id",shop).single();
    if(readError||linked?.provider_id!==provider||linked.customer_ref!==customer)throw Error("Vínculo em conciliação.");
  }
  if(!provider)throw Error("Assinatura inválida.");
  return provider;
}

async function verifyTrialBilling(db:SupabaseClient,shop:string,trial:TrialConfirmation,provider:string,remote:RemotePlan,payments:Charge[],hasMore:boolean|undefined,deps:ProviderDependencies) {
    const first=payments.filter(x=>x.dueDate===trial.due&&x.status!=="DELETED");
    if(hasMore||first.length>1||payments.some(x=>x.dueDate<trial.due&&x.status!=="DELETED")||
       centsFromAsaas(remote.value)!==trial.amount||
       (remote.nextDueDate!==trial.due&&first.length!==1)||
       first.some(x=>x.billingType!=="PIX"||centsFromAsaas(x.value)!==trial.amount))
      throw Error("Primeiro vencimento em conciliação.");
    // Se o Asaas já emitiu a cobrança, registre seu ID real; se ainda não, o cron/webhook fará isso.
    for(const charge of first)await deps.settle("trial:"+charge.id+":"+charge.status,charge,new Date().toISOString());
    const {data,error}=await db.rpc("confirm_trial_billing",{shop,actor:trial.actor,provider,amount:trial.amount,due:trial.due});
    if(error||data!==true)throw Error("Ativação em conciliação.");
}

export async function ensurePlanProvider(db:SupabaseClient,shop:string,local:LocalPlan,identity:BillingIdentity,due:string,trial?:TrialConfirmation,deps:ProviderDependencies=liveDependencies){
  const customer=await deps.getCustomer(db,shop,identity);
  if(local.customer_ref&&local.customer_ref!==customer)throw Error("Pagador inconsistente; conciliação necessária.");
  const provider=await resolveProvider(db,shop,local,customer,due,deps);
  if(!/^sub_[a-zA-Z0-9_]+$/.test(provider))throw Error("Assinatura inválida.");
  const remote=await deps.asaas<RemotePlan>("/subscriptions/"+provider);
  verify(remote,provider,shop,customer);
  if(centsFromAsaas(remote.value)!==local.monthly_cents)throw Error("Valor da recorrência divergente.");
  const {data:payments,hasMore}=await deps.asaas<{data:Charge[];hasMore?:boolean}>(`/subscriptions/${provider}/payments?limit=100`);
  if(!Array.isArray(payments)||payments.some(x=>x.subscription!==provider))throw Error("Cobrança de outra assinatura.");
  if(trial)await verifyTrialBilling(db,shop,trial,provider,remote,payments,hasMore,deps);
  return {provider,payments,hasMore};
}
