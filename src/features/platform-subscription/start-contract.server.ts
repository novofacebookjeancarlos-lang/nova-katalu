import {startCommercialQuote} from "./commercial-gateway.server.ts";
import {upgradeErrorMessage} from "./personalized-pricing/upgrade-errors";
import {schedulePaidUpgrade,expectedPixCents} from "./personalized-pricing/paid-upgrade.server";
import { confirmTrial } from "./personalized-pricing/unified-plan.server";
import { ensurePlanProvider } from "./plan-provider.server";
import { validBillingIdentity } from "./billing-document";
import { findRenewalInvoice } from "./plan-account";
import { loadPixPayment } from "./pix-payment.server";
import type { PixPayment } from "./pix-payment";
import { amountForSalesMode } from "./pricing.server";


import type { SupabaseClient, User } from "@supabase/supabase-js";
import type { AsaasEnvironment } from "../../lib/asaas.server.ts";

const respond = (status: number, message: string, pix?: PixPayment) => Response.json({ message, pix }, { status, headers: { "Cache-Control": "no-store" } });


type Shop = { id: string; onboarding_step: number; sales_mode: string; suspended_at: string | null };
type ConfirmedUser = User & { email: string };

async function resolvePlanPrice(db:SupabaseClient,shop:Shop,user:ConfirmedUser,startingTrial:boolean) {
  const {data:contract,error:contractError}=await db.from("subscriptions").select("id,monthly_cents,provider_id").eq("store_id",shop.id).eq("kind","plan").maybeSingle();
  if(contractError)throw contractError;
  const {data:terms,error:termsError}=await db.from("personalized_contract_state").select("contract_id").eq("store_id",shop.id).maybeSingle();
  if(termsError)throw termsError;
  let cents: number;
  try {
    if(startingTrial&&contract&&terms)cents=contract.monthly_cents;
    else if(terms&&contract&&!contract.provider_id){
      const {data,error}=await db.rpc("prepare_personalized_trial_conversion",{shop:shop.id,actor:user.id,expected_cents:contract.monthly_cents});
      if(error||data!==contract.id)return respond(409,"A cortesia ainda está vigente ou a assinatura requer conciliação.");
      cents=contract.monthly_cents;
    }else if(contract?.provider_id)cents=contract.monthly_cents;
    else {
      const {data:campaign,error}=await db.from("personalized_trial_campaign").select("enabled,eligible_from").eq("singleton",true).single();
      if(error)throw error;
      if(campaign&&Date.parse(user.created_at)>=Date.parse(campaign.eligible_from))return respond(409,"Escolha seu plano personalizado antes de pagar.");
      cents = amountForSalesMode(shop.sales_mode);
    }
  } catch {
    return respond(409, "Plano indisponível ou em conciliação.");
  }
  return {cents,personalized:!!terms};
}

/** Environment and price can change only before the first financial binding. */
async function preparePlanContract(db:SupabaseClient,environment:AsaasEnvironment,shopId:string,cents:number) {
  const { error: upsertError } = await db.rpc("ensure_plan_contract", { shop: shopId, amount: cents });
  if (upsertError) throw upsertError;
  const { data: local, error: readError } = await db.from("subscriptions").select("*").eq("store_id", shopId).eq("kind","plan").single();
  if (readError) throw readError;
  if (local.canceled_at) return respond(409, "Assinatura cancelada. A reativação ainda exige operação assistida.");
  if (local.provider_environment !== environment) {
    // Migração de ambiente só para contas sem vínculo financeiro iniciado.
    if (local.provider_id || local.customer_ref || local.paid_until ||
        local.creating_since || local.customer_creating_since || local.status !== "pending")
      return respond(409, "Assinatura de outro ambiente financeiro. Regularize antes de cobrar.");
    const { data: moved, error: switchError } = await db.from("subscriptions")
      .update({ provider_environment: environment })
      .eq("store_id",shopId).eq("kind","plan").eq("provider_environment",local.provider_environment)
      .is("provider_id",null).is("customer_ref",null).is("paid_until",null)
      .eq("status","pending").is("creating_since",null).is("customer_creating_since",null).select("provider_environment").maybeSingle();
    if (switchError || !moved)
      return respond(409, "Mudança de ambiente financeiro requer conciliação.");
    local.provider_environment = moved.provider_environment;
  }
  if (!local.provider_id && !local.creating_since && local.monthly_cents !== cents) {
    if (local.paid_until || local.status !== "pending")
      return respond(409, "Preço da assinatura divergente. Conciliação necessária antes de cobrar.");
    const { data: updated, error: priceError } = await db.from("subscriptions")
      .update({ monthly_cents: cents }).eq("store_id", shopId).eq("kind","plan")
      .is("provider_id", null).is("creating_since", null).is("paid_until", null).eq("status", "pending").eq("monthly_cents", local.monthly_cents)
      .select("monthly_cents").maybeSingle();
    if (priceError || !updated)
      return respond(409, "A assinatura mudou durante a contratação. Consulte novamente.");
    local.monthly_cents = updated.monthly_cents;
  }
  return local;
}

/** Existing contracting cases, invoked only after route authentication and ownership checks. */
export async function startContract(db: SupabaseClient, environment: AsaasEnvironment, shop: Shop,
 user: ConfirmedUser, body: Record<string, unknown>) {
 const { billingName, cpfCnpj } = body;
  if(body.action==="acceptQuote"||body.action==="recoverQuote"){
    try{return Response.json(await startCommercialQuote(db,environment,shop.id,user,body),{headers:{"Cache-Control":"no-store"}});}
    catch{return respond(409,"Cotação indisponível ou em conciliação. Consulte a contratação antes de tentar novamente.");}
  }
  if(body.action==="upgradePaid"){
    try{return Response.json(await schedulePaidUpgrade(db,shop.id,user.id,body),{headers:{"Cache-Control":"no-store"}});}catch(cause){return respond(409,upgradeErrorMessage(cause));}
  }
  if(body.action==="upgradeTrial"||body.action==="selectPlan"){
    try{const trial=await confirmTrial(db,shop.id,user.id,body);return trial?Response.json({trial},{headers:{"Cache-Control":"no-store"}}):respond(400,"Seleção ou valor inválido.");}catch{return respond(409,"Cortesia indisponível ou alteração não permitida.");}
  }
  if(typeof billingName!=="string"||typeof cpfCnpj!=="string")return respond(400,"Informe os dados de faturamento.");
  const identity={name:billingName,cpfCnpj,email:user.email};
  if(!validBillingIdentity(identity))return respond(400,"Dados de faturamento inválidos.");
  const startingTrial=body.action==="startTrial"||body.action==="resumeTrial";
  if(body.action==="startTrial"){
    try{if(!await confirmTrial(db,shop.id,user.id,body))return respond(400,"Seleção ou valor inválido.");}
    catch{return respond(409,"Cortesia indisponível ou alteração não permitida.");}
  }
  const {data:trial,error:trialError}=await db.from("personalized_trials").select("first_due_on,ends_at,billing_ready_at,revoked_at,actor_id").eq("store_id",shop.id).maybeSingle();
  if(trialError)throw trialError;
  if(startingTrial&&(!trial||trial.actor_id!==user.id||trial.revoked_at||Date.parse(trial.ends_at)<=Date.now()))return respond(409,"Cortesia indisponível ou alteração não permitida.");
  if(!startingTrial&&trial&&!trial.billing_ready_at)return respond(409,"Finalize a ativação da cortesia antes de pagar.");
  const price=await resolvePlanPrice(db,shop,user,startingTrial);
  if(price instanceof Response)return price;
  const local=await preparePlanContract(db,environment,shop.id,price.cents);
  if(local instanceof Response)return local;
  const due=startingTrial&&trial?trial.first_due_on:price.personalized?local.first_due_on:new Intl.DateTimeFormat("fr-CA",{timeZone:"America/Sao_Paulo",dateStyle:"short"}).format(new Date());
  const {provider,payments}=await ensurePlanProvider(db,shop.id,local,identity,due,startingTrial&&trial?{shop:shop.id,actor:user.id,due,amount:local.monthly_cents}:undefined);
  if(startingTrial)return Response.json({trial:{active:true,firstDueOn:due,monthlyCents:local.monthly_cents}},{headers:{"Cache-Control":"no-store"}});
  const payment = findRenewalInvoice(payments);
  if (!payment) return respond(200, "Assinatura localizada. Consulte a mensalidade para verificar a cobrança.");
  return respond(200, "", await loadPixPayment(payment.id, provider, await expectedPixCents(db,shop.id,local.id,payment.id,payment.dueDate)));

}
