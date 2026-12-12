/** Katáluu commercial HTTP boundary. Only the canonical SQL authority can price,
 * grant rights, or change recurring contract items. No Asaas SDK in this module. */
import type {SupabaseClient} from "@supabase/supabase-js";
import {adminDb,asaasEnvironment} from "../../lib/asaas.server.ts";
import {publicDb} from "../../lib/supabase.ts";
import {readBoundedJson,RequestBodyTooLarge} from "../../lib/bounded-json.server.ts";
import {accountContext} from "../platform-subscription/billing-durable-queue.server.ts";
import {startCanonicalBundle} from "./canonical-bundle-provider.server.ts";
import {getOrCreateAsaasCustomer} from "../platform-subscription/asaas-customer.server.ts";
import {validBillingIdentity} from "../platform-subscription/billing-document.ts";
import {billingCanonicalInvoices} from "../platform-subscription/billing-control.server.ts";
import {assertCanonicalLifecycle} from "../platform-subscription/billing-environment.server.ts";
import {canCreateCommercialQuote} from "../platform-subscription/billing-durable-policy.ts";
import {verifyControlSession} from "../control/admin-session.server.ts";
import {validChosenStoreSlug,provisionalStoreSlug} from "../../lib/host-routing.ts";

type MapObject = Record<string,unknown>;
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const noStore={headers:{"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}};
const reply=(status:number,data:object)=>Response.json(data,{status,...noStore});
const isRecord=(x:unknown):x is MapObject=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const isUuid=(x:unknown):x is string=>typeof x==="string"&&uuid.test(x);
const dateOnly=(x:unknown):x is string=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x);
const code=(x:unknown):x is string=>typeof x==="string"&&/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)*$/.test(x)&&x.length<=80;
const text=(x:unknown,min=1,max=240):x is string=>typeof x==="string"&&x.trim().length>=min&&x.length<=max;
const rpc=async <T>(db:SupabaseClient,name:string,args:MapObject):Promise<T>=>{
  const {data,error}=await db.rpc(name,args);
  if(error)throw new Error("COMMERCIAL_RPC_UNAVAILABLE: "+name);
  return data as T;
};
const bearer=(r:Request)=>r.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1]??null;

async function readBody(request:Request):Promise<MapObject|null>{
 try {const body=await readBoundedJson(request);return isRecord(body)?body:null;}
 catch(e){if(e instanceof RequestBodyTooLarge)throw e;return null;}
}

/** Server-side GoTrue identity + live Control lock, never browser claims. */
async function merchantSession(request:Request){
 const token=bearer(request);
 if(!token)return null;
 const db=adminDb();
 const {data,error}=await db.auth.getUser(token);
 if(error||!data.user?.email_confirmed_at)return null;
 const scoped=publicDb(token);
 if(!scoped)return null;
 const {data:allowed,error:denied}=await scoped.rpc("control_account_allowed");
 if(denied||allowed!==true)return null;
 return {db,actor:data.user.id,token,email:data.user.email};
}
async function storeFor(db:SupabaseClient,actor:string){
 const {data,error}=await db.from("stores").select("id").eq("owner_id",actor).limit(1).maybeSingle();
 if(error)throw new Error("COMMERCIAL_STORE_LOOKUP");
 return data?.id??null;
}
async function verifiedAccount(db:SupabaseClient):Promise<{environment:"sandbox"|"production";account:string}>{
 const environment=asaasEnvironment();
 await assertCanonicalLifecycle(db);
 const account=await accountContext(db,environment,false);
 return {environment,account};
}
function apiError(error:unknown):Response{
 if(error instanceof RequestBodyTooLarge)return reply(413,{message:"Solicitação muito grande."});
 return reply(409,{message:"Operação comercial indisponível ou em conciliação; consulte o contrato antes de tentar novamente."});
}

import { merchantSelfServiceAllowed } from "../../lib/product-scope.ts";

export async function commercialGet(request:Request):Promise<Response>{
 const params=new URL(request.url).searchParams;
 if(params.size>1||[...params.keys()].some(k=>k!=="view"))return reply(400,{message:"Consulta inválida."});
 const view=params.get("view")??"catalog";
 if (!merchantSelfServiceAllowed(view)) return reply(404,{message:"Recurso indisponível."});
 try{
  if(view==="lifetimeStatus"){
   const session=await merchantSession(request);
   if(!session)return reply(401,{message:"Confirme seu e-mail e entre na conta."});
   return reply(200,{selection:await rpc<unknown>(session.db,"merchant_lifetime_status",{p_actor:session.actor})});
  }
  if(view==="catalog"){
   const session=await merchantSession(request);
   const shop=session?await storeFor(session.db,session.actor):null;
   const db=adminDb();
   const catalog=await rpc<unknown>(db,"commercial_catalog",{shop});
   const campaign=await db.from("personalized_trial_campaign").select("enabled").eq("singleton",true).single();
   if(campaign.error)throw Error("COMMERCIAL_CAMPAIGN_UNAVAILABLE");
   return reply(200,{offers:catalog,trialCampaignEnabled:campaign.data?.enabled===true});
  }
  if(view==="state"){
   const session=await merchantSession(request);
   if(!session)return reply(401,{message:"Confirme seu e-mail e entre na conta."});
   // After email verification the minimal store is created on the first
   // authenticated commercial read, with no visual configuration prerequisite.
   const shop=await storeFor(session.db,session.actor)??await rpc<string>(
    session.db,"commercial_ensure_minimal_store",{p_actor:session.actor,p_slug:null});
   return reply(200,{state:await rpc<unknown>(session.db,"commercial_trial_checkout_state",{p_store:shop,p_actor:session.actor})});
  }
  return reply(404,{message:"Consulta indisponível."});
 }catch{return reply(503,{message:"Catálogo comercial indisponível."});}
}

/** No legacy selectPlan, startTrial, addon POST or frontend-calculated quote is admitted. */
export async function commercialPost(request:Request):Promise<Response>{
 const session=await merchantSession(request);
 if(!session)return reply(401,{message:"Confirme seu e-mail e entre na conta."});
 let body:MapObject|null;
 try{body=await readBody(request);}catch(e){return apiError(e);}
 if(!body)return reply(400,{message:"Solicitação inválida."});
 const {action}=body;
 if (!merchantSelfServiceAllowed(action)) return reply(404,{message:"Recurso indisponível."});
 try{
  if(action==="lifetimeRequest"){
   if(body.mode!=="catalog"&&body.mode!=="storefront")return reply(400,{message:"Escolha Catálogo ou Loja virtual."});
   return reply(200,{selection:await rpc<unknown>(session.db,"merchant_lifetime_request",{p_actor:session.actor,p_mode:body.mode})});
  }
  if(action==="ensureStore"){
   if(!text(body.name,2,100)||typeof body.slug!=="string"||!validChosenStoreSlug(body.slug))return reply(400,{message:"Informe um nome e endereço válidos para sua loja."});
   const {data,error}=await session.db.rpc("commercial_set_store_identity",{p_actor:session.actor,p_name:body.name.trim(),p_slug:body.slug});
   if(error?.code==="23505")return reply(409,{message:"Este endereço já está em uso. Escolha outro."});
   if(error?.message==="COMMERCIAL_IDENTITY_ALREADY_SET")return reply(409,{message:"Sua loja já possui um endereço definido. Atualize a página."});
   if(error||!data)return reply(409,{message:"Não foi possível salvar a identidade da loja."});
   return reply(200,data);
  }
  const shop=await storeFor(session.db,session.actor);
  if(!shop)return reply(409,{message:"Confirme sua conta e crie sua loja antes de contratar."});
  if(action==="quote"){
   const identity=await session.db.from("stores").select("slug").eq("id",shop).eq("owner_id",session.actor).single();
   if(identity.error||!identity.data||provisionalStoreSlug(identity.data.slug,session.actor))return reply(409,{message:"Escolha o endereço da sua loja antes de contratar."});
   if(!canCreateCommercialQuote(asaasEnvironment()))return reply(503,{message:"Novas contratações indisponíveis."});
   if(!Array.isArray(body.items)||body.items.length<1||body.items.length>50||
      !body.items.every(x=>isRecord(x)&&isUuid(x.offerId)&&Number.isSafeInteger(x.quantity)&&
      Number(x.quantity)>=1&&Number(x.quantity)<=1000)||
      (body.activationPreference!==undefined&&
       !["immediate","next_renewal"].includes(String(body.activationPreference))))
    return reply(400,{message:"Seleção de ofertas inválida."});
   const provider=await verifiedAccount(session.db);
   if(provider.environment==="production"&&!await rpc<boolean>(session.db,"billing_initial_sale_allowed",{
    p_store:shop,p_actor:session.actor,p_account:provider.account,
   }))return reply(503,{message:"Novas contratações indisponíveis."});
   const quote=await rpc<MapObject>(session.db,"commercial_quote_bundle",{
    p_store:shop,p_actor:session.actor,p_environment:provider.environment,
    p_account:provider.account,p_items:body.items,
    p_activation_preference:body.activationPreference??"immediate"});
   if(!isUuid(quote.quoteId)||!isUuid(provider.account))throw new Error("COMMERCIAL_FINANCE_QUOTE_IDENTITY_REQUIRED");
   const terms=await rpc<MapObject>(session.db,"billing_price_bundle",{
     p_store:shop,p_actor:session.actor,p_environment:provider.environment,
     p_account:provider.account,p_quote:quote.quoteId});
   if(terms.requiresExplicitSchedule===true)
     return reply(200,{quote,terms,requiresExplicitSchedule:true});
   if(quote.financeQuoteRequired===true){
     const details=await rpc<MapObject>(session.db,"commercial_quote_details",{p_store:shop,p_actor:session.actor,p_quote:quote.quoteId});
     if(typeof details.quoteHash!=="string"||!/^[a-f0-9]{64}$/.test(details.quoteHash))throw Error("COMMERCIAL_FINANCE_QUOTE_REQUIRED");
     quote.quoteHash=details.quoteHash;
   }
   return reply(200,{quote,terms});
  }
  if(action==="payBundle"||action==="recoverBundle"){
   await assertCanonicalLifecycle(session.db);
   if(!isUuid(body.operationId)||!session.email)return reply(400,{message:"Operação financeira inválida."});
   const state=await rpc<MapObject>(session.db,"commercial_trial_checkout_state",{p_store:shop,p_actor:session.actor});
   if(state.trialEligible===true&&isRecord(state.trialOffer)&&state.trialOffer.operationId===body.operationId)
    return reply(409,{message:"Ative seu teste gratuito antes da primeira cobrança."});
   const result=await startCanonicalBundle(session.db,asaasEnvironment(),shop,{id:session.actor,email:session.email},body);
   return reply(200,result);
  }
  if(action==="quoteDetails"){
   if(!isUuid(body.quoteId))return reply(400,{message:"Cotação inválida."});
   const quote=await rpc<unknown>(session.db,"commercial_quote_details",{
    p_store:shop,p_actor:session.actor,p_quote:body.quoteId});
   return reply(200,{quote});
  }
  if(action==="accept"){
   if(!canCreateCommercialQuote(asaasEnvironment()))return reply(503,{message:"Novas contratações indisponíveis."});
   if(!isUuid(body.quoteId)||!isUuid(body.operationId)||
    typeof body.expectedHash!=="string"||!/^[a-f0-9]{64}$/.test(body.expectedHash)||
    body.confirmed!==true)return reply(400,{message:"Aceite inválido."});
   const provider=await verifiedAccount(session.db);
   const accepted=await rpc<unknown>(session.db,"commercial_accept_bundle",{
    p_store:shop,p_actor:session.actor,p_environment:provider.environment,
    p_account:provider.account,p_quote:body.quoteId,p_operation:body.operationId,
    p_expected_hash:body.expectedHash});
   // This does NOT collect money: handoff to Roberto's financial writer.
   return reply(202,{accepted,finance:"awaiting_verified_provider_observation"});
  }
  if(action==="trial"){
   if(!isUuid(body.operationId)||body.confirmed!==true)
    return reply(400,{message:"O período de cortesia exige consentimento explícito."});
   if(body.automaticBilling!==true)return reply(400,{message:"Confirme o agendamento da primeira cobrança após o teste gratuito."});
   {
    if(!canCreateCommercialQuote(asaasEnvironment()))return reply(503,{message:"Novas contratações indisponíveis."});
    const identity={name:typeof body.billingName==="string"?body.billingName:"",cpfCnpj:typeof body.cpfCnpj==="string"?body.cpfCnpj:"",email:session.email??""};
    if(!validBillingIdentity(identity))return reply(400,{message:"Informe nome e CPF ou CNPJ válidos para a cobrança futura."});
    const state=await rpc<MapObject>(session.db,"commercial_trial_checkout_state",{p_store:shop,p_actor:session.actor});
    const offer=state.trialOffer,billing=state.trialBilling;
    if(!(isRecord(offer)&&offer.operationId===body.operationId)&&!(isRecord(billing)&&billing.operationId===body.operationId&&!billing.cancelled))
      return reply(409,{message:"O teste gratuito não está disponível para esta contratação."});
    const provider=await verifiedAccount(session.db);
    const customer=await getOrCreateAsaasCustomer(session.db,shop,identity);
    const result=await rpc<unknown>(session.db,"commercial_start_scheduled_trial",{
      p_store:shop,p_actor:session.actor,p_environment:provider.environment,p_account:provider.account,
      p_operation:body.operationId,p_customer:customer,p_consent:true});
    return reply(200,{trial:result,finance:"no_fake_payment_or_addon_subscription"});
   }
  }
  if(action==="cancelTrialBilling"){
   if(!isUuid(body.operationId)||body.confirmed!==true)return reply(400,{message:"Confirme o cancelamento da cobrança futura."});
   const cancelled=await rpc<boolean>(session.db,"commercial_cancel_trial_billing",{
    p_store:shop,p_actor:session.actor,p_operation:body.operationId,p_consent:true});
   return reply(200,{cancelled});
  }
  if(action==="cancel"||action==="cancelPlan"){
   await assertCanonicalLifecycle(session.db);
   if(!isUuid(body.operationId)||!text(body.reason,8,240)||body.confirmed!==true)
    return reply(400,{message:"Informe o motivo e identificador da solicitação."});
   const requestResult=await rpc<unknown>(session.db,"commercial_request_cancellation",{
    p_store:shop,p_actor:session.actor,p_operation:body.operationId,p_reason:body.reason});
   return reply(202,{request:requestResult,finance:"requires_roberto_provider_confirmation"});
  }
  return reply(410,{message:"Fluxo comercial antigo descontinuado. Atualize sua tela."});
 }catch(e){return apiError(e);}
}

/** Miguel's Control uses these contracts; MFA and session proof are mandatory. */
export async function commercialControl(request:Request):Promise<Response>{
 const token=bearer(request);
 const scoped=token?publicDb(token):null;
 if(!scoped||!token)return reply(401,{message:"Entre novamente no Control."});
 const check=await verifyControlSession(scoped,token);
 if(!check.ok)return reply(check.status,{message:"Control não autorizado."});
 const actor=check.session.user.id, db=adminDb();
 const proof={p_session:check.session.sessionId,p_exp:check.session.expiresAt};
 if(request.method==="GET"){
  try{
   const store=new URL(request.url).searchParams.get("store");
   if(store!==null&&!isUuid(store))return reply(400,{message:"Loja inválida."});
   if(new URL(request.url).searchParams.get("view")==="invoices"){
    const params=new URL(request.url).searchParams;
    const invoices=await billingCanonicalInvoices(token,store,Number(params.get("limit")??30),Number(params.get("offset")??0));
    return reply(200,{invoices});
   }
   const [offers,state]=await Promise.all([
    rpc<unknown>(db,"commercial_control_catalog_verified",{actor,...proof}),
    store?rpc<unknown>(db,"commercial_control_store_snapshot_verified",
     {p_actor:actor,p_store:store,...proof}):Promise.resolve(null),
   ]);
   const lifetime=store?await rpc<unknown>(db,"control_lifetime_status_verified",{p_actor:actor,p_store:store,...proof}):null;
   return reply(200,{offers,state,lifetime});
  }catch{return reply(503,{message:"Catálogo do Control indisponível."});}
 }
 let body:MapObject|null;
 try{body=await readBody(request);}catch(e){return apiError(e);}
 if(!body)return reply(400,{message:"Operação inválida."});
 try{
  if(body.action==="lifetimeApprove"){
   if(!isUuid(body.storeId)||!text(body.reason,8,240))return reply(400,{message:"Informe a loja e o motivo da liberação."});
   return reply(200,{grantId:await rpc<string>(db,"control_lifetime_approve_verified",{...proof,p_actor:actor,p_store:body.storeId,p_reason:body.reason})});
  }
  if(body.action==="define"){
   if(!code(body.code)||!text(body.name,2,140)||!["base","expansion","addon","consumption"].includes(String(body.kind))||
    !["catalog","storefront","any"].includes(String(body.mode))||!Number.isInteger(body.products)||!Number.isInteger(body.photos)||
    !Number.isInteger(body.maxQuantity)||!Array.isArray(body.dependencies)||!body.dependencies.every(code)||
    !["draft","available","paused","archived"].includes(String(body.status))||
    (body.privateStoreId!==null&&body.privateStoreId!==undefined&&!isUuid(body.privateStoreId)))
    return reply(400,{message:"Definição inválida."});
   return reply(200,{code:await rpc<string>(db,"commercial_control_define_offer_verified",{
    ...proof,p_actor:actor,p_code:body.code,p_name:body.name,p_kind:body.kind,p_mode:body.mode,
    p_products:body.products,p_photos:body.photos,p_service:body.service??null,
    p_dependencies:body.dependencies,p_max_quantity:body.maxQuantity,
    p_private_store:body.privateStoreId??null,p_status:body.status})});
  }
  if(body.action==="publish"){
   if(!code(body.code)||!text(body.version,1,80)||!Number.isSafeInteger(body.monthlyCents)||
    Number(body.monthlyCents)<1||typeof body.salesEnabled!=="boolean"||typeof body.featureEnabled!=="boolean")
    return reply(400,{message:"Preço ou revisão inválido."});
   return reply(200,{offerId:await rpc<string>(db,"commercial_control_publish_price_verified",{
    ...proof,p_actor:actor,p_code:body.code,p_version:body.version,p_monthly_cents:body.monthlyCents,
    p_enable_sales:body.salesEnabled,p_enable_feature:body.featureEnabled})});
  }
  if(body.action==="availability"){
   if(!code(body.code)||typeof body.salesEnabled!=="boolean"||typeof body.featureEnabled!=="boolean")
    return reply(400,{message:"Disponibilidade inválida."});
   return reply(200,{ok:await rpc<boolean>(db,"commercial_control_availability_verified",{
    ...proof,p_actor:actor,p_code:body.code,p_sales:body.salesEnabled,p_feature:body.featureEnabled})});
  }
  if(body.action==="grant"){
   if(!isUuid(body.storeId)||!isUuid(body.quoteId)||!["trial","courtesy","lifetime"].includes(String(body.kind))||
    !dateOnly(body.startsOn)||!text(body.reason,8,240)||
    (body.endsExclusive!==null&&body.endsExclusive!==undefined&&!dateOnly(body.endsExclusive)))
    return reply(400,{message:"Concessão inválida."});
   return reply(200,{grantId:await rpc<string>(db,"commercial_control_grant_verified",{
    ...proof,p_actor:actor,p_store:body.storeId,p_quote:body.quoteId,p_kind:body.kind,
    p_starts_on:body.startsOn,p_ends_exclusive:body.endsExclusive??null,
    p_reason:body.reason})});
  }
  if(body.action==="revoke"){
   if(!isUuid(body.storeId)||!isUuid(body.grantId)||!text(body.reason,8,240))
    return reply(400,{message:"Revogação inválida."});
   return reply(200,{revoked:await rpc<boolean>(db,"commercial_control_revoke_grant_verified",{
    ...proof,p_actor:actor,p_store:body.storeId,p_grant:body.grantId,p_reason:body.reason})});
  }
  return reply(410,{message:"Operação Control antiga descontinuada."});
 }catch{return reply(409,{message:"Alteração comercial indisponível; recarregue o estado antes de tentar novamente."});}
}
