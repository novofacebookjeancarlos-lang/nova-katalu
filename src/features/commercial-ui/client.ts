import type {SupabaseClient} from "@supabase/supabase-js";
import {parseCommercialCatalog,parseCommercialState,parseQuote,parseInvoices,parseMerchantFinance,type CommercialQuote} from "./contracts";
import {validPixQr,type PixPayment} from "../commercial-core/pix-payment";
import {apiError, userErrorMessage, UserError} from "../../lib/user-errors";

const readableError="Não foi possível consultar as condições comerciais. Recarregue a página e tente novamente. Se continuar, procure o suporte.";
const commercialMessages: Readonly<Record<string,string>> = {
 "Solicitação muito grande.": "Solicitação muito grande.",
 "Operação comercial indisponível ou em conciliação; consulte o contrato antes de tentar novamente.": "A operação não pôde ser concluída ou está em conciliação. Consulte sua assinatura antes de tentar novamente.",
 "Consulta inválida.": "Consulta inválida.",
 "Confirme seu e-mail e entre na conta.": "Confirme seu e-mail e entre na conta.",
 "Consulta indisponível.": "Consulta indisponível.",
 "Catálogo comercial indisponível.": "Não foi possível carregar os planos disponíveis. Tente novamente.",
 "Solicitação inválida.": "Solicitação inválida.",
 "Endereço da loja inválido.": "Endereço da loja inválido.",
 "Informe um nome e endereço válidos para sua loja.": "Informe um nome e endereço válidos para sua loja.",
 "Este endereço já está em uso. Escolha outro.": "Este endereço já está em uso. Escolha outro.",
 "Sua loja já possui um endereço definido. Atualize a página.": "Sua loja já possui um endereço definido. Atualize a página.",
 "Não foi possível salvar a identidade da loja.": "Não foi possível salvar a identidade da loja.",
 "Escolha o endereço da sua loja antes de contratar.": "Escolha o endereço da sua loja antes de contratar.",
 "Confirme sua conta e crie sua loja antes de contratar.": "Confirme sua conta e crie sua loja antes de contratar.",
 "Novas contratações indisponíveis.": "Novas contratações estão temporariamente indisponíveis. Tente novamente mais tarde ou fale com o suporte.",
 "Seleção de ofertas inválida.": "Seleção de ofertas inválida.",
 "Operação financeira inválida.": "Operação financeira inválida.",
 "Cotação inválida.": "Cotação inválida.",
 "Aceite inválido.": "Aceite inválido.",
 "O período de cortesia exige consentimento explícito.": "O período de cortesia exige consentimento explícito.",
 "Informe nome e CPF ou CNPJ válidos para a cobrança futura.": "Informe nome e CPF ou CNPJ válidos para a cobrança futura.",
 "O teste gratuito não está disponível para esta contratação.": "O teste gratuito não está disponível para esta contratação.",
 "Ative seu teste gratuito antes da primeira cobrança.": "Ative seu teste gratuito antes da primeira cobrança.",
 "Confirme o cancelamento da cobrança futura.": "Confirme o cancelamento da cobrança futura.",
 "Confirme o agendamento da primeira cobrança após o teste gratuito.": "Confirme o agendamento da primeira cobrança após o teste gratuito.",
 "Informe o motivo e identificador da solicitação.": "Informe o motivo e identificador da solicitação.",
 "Acesso bloqueado.": "Acesso bloqueado.",
 "Banco indisponível.": "Banco indisponível.",
 "Financeiro em conciliação.": "Financeiro em conciliação.",
 "Cobrança inválida.": "Cobrança inválida.",
 "Não foi possível consultar o contrato comercial.": "Não foi possível consultar o contrato comercial."
};
async function commercialFetch(path:string,db?:SupabaseClient,init?:RequestInit){
 const headers=new Headers(init?.headers);
 if(db){
  const {data,error}=await db.auth.getSession();
  if(error||!data.session)throw new Error("SESSAO_INDISPONIVEL");
  headers.set("Authorization",`Bearer ${data.session.access_token}`);
 }
 if(init?.body)headers.set("Content-Type","application/json");
 let response:Response;
 try{response=await fetch(path,{...init,headers,cache:"no-store"});}
 catch{throw new UserError("Não foi possível conectar ao serviço comercial. Confira sua conexão e consulte sua assinatura antes de tentar novamente.");}
 if(!response.ok){
  const body:unknown=await response.json().catch(()=>null);
  const message=body&&typeof body==="object"&&"message" in body?body.message:undefined;
  throw apiError(response.status,message,commercialMessages,readableError);
 }
 return response.json() as Promise<unknown>;
}
export async function saveStoreIdentity(db:SupabaseClient,name:string,slug:string){
 const result=await commercialFetch("/api/commercial",db,{method:"POST",body:JSON.stringify({action:"ensureStore",name,slug})});
 if(!result||typeof result!=="object"||!("storeId" in result)||typeof result.storeId!=="string"||!("slug" in result)||result.slug!==slug)throw Error("STORE_IDENTITY_UNCONFIRMED");
 return result;
}
export async function catalogPresentation(db?:SupabaseClient){
 const payload=await commercialFetch("/api/commercial?view=catalog",db);
 return {offers:parseCommercialCatalog(payload),trialCampaignEnabled:!!payload&&typeof payload==="object"&&"trialCampaignEnabled" in payload&&payload.trialCampaignEnabled===true};
}
export async function catalog(db?:SupabaseClient){
 return (await catalogPresentation(db)).offers;
}
export async function state(db:SupabaseClient){
 const payload=await commercialFetch("/api/commercial?view=state",db);
 return parseCommercialState(payload);
}
export async function quote(db:SupabaseClient,items:Array<{offerId:string;quantity:number}>,activationPreference:"immediate"|"next_renewal"="immediate"):Promise<CommercialQuote>{
 const payload=await commercialFetch("/api/commercial",db,{method:"POST",body:JSON.stringify({action:"quote",items,activationPreference})});
 return parseQuote(payload);
}
export async function accept(db:SupabaseClient,q:CommercialQuote,operationId:string){
 const payload=await commercialFetch("/api/commercial",db,{method:"POST",body:JSON.stringify({action:"accept",quoteId:q.quoteId,expectedHash:q.quoteHash,operationId,confirmed:true})});
 if(!payload||typeof payload!=="object"||!("finance" in payload)||payload.finance!=="awaiting_verified_provider_observation")
  throw new Error("COMMERCIAL_ACCEPT_INVALID");
 if(!("accepted" in payload)||!payload.accepted||typeof payload.accepted!=="object"||!("operationId" in payload.accepted)||payload.accepted.operationId!==operationId)throw Error("COMMERCIAL_ACCEPT_IDENTITY");
 return payload;
}
export async function startTrial(db:SupabaseClient,operationId:string,identity:{billingName:string;cpfCnpj:string}){
 const payload=await commercialFetch("/api/commercial",db,{method:"POST",body:JSON.stringify({action:"trial",operationId,confirmed:true,automaticBilling:true,...identity})});
 if(!payload||typeof payload!=="object"||!("finance" in payload)||payload.finance!=="no_fake_payment_or_addon_subscription"||
    !("trial" in payload)||!payload.trial||typeof payload.trial!=="object"||
    !("paid" in payload.trial)||payload.trial.paid!==false||
    !("endsExclusive" in payload.trial)||typeof payload.trial.endsExclusive!=="string"||
    !/^\d{4}-\d{2}-\d{2}$/.test(payload.trial.endsExclusive))throw Error("COMMERCIAL_TRIAL_INVALID");
 return payload.trial;
}
export async function cancelTrialBilling(db:SupabaseClient,operationId:string){
 const p=await commercialFetch("/api/commercial",db,{method:"POST",body:JSON.stringify({action:"cancelTrialBilling",operationId,confirmed:true})});
 if(!p||typeof p!=="object"||!("cancelled" in p)||p.cancelled!==true)throw Error("TRIAL_CANCEL_UNCONFIRMED");
}
export function commercialError(error:unknown){
 if(error instanceof Error&&error.message==="COMMERCIAL_EXPLICIT_SCHEDULE_REQUIRED")return "O valor proporcional não atinge o mínimo do provedor. Escolha expressamente a próxima renovação para solicitar outra cotação.";
 if(error instanceof Error&&["COMMERCIAL_CONTRACT_PRICE_CHANGE_DENIED","COMMERCIAL_CONTRACT_PRICE_MISSING","COMMERCIAL_EXISTING_PRICE_UNAVAILABLE"].includes(error.message))return "O preço de um item já contratado não está disponível para esta alteração. Nenhum preço foi substituído. Consulte o suporte antes de continuar.";
 if(error instanceof Error&&error.message==="SESSAO_INDISPONIVEL")return "Entre na sua conta e confirme seu e-mail para continuar.";
 // Do not leak SQLSTATE, Supabase errors, API details or stack traces to tenants.
 return userErrorMessage(error,readableError);
}

export async function payment(db:SupabaseClient,operationId:string,create:boolean,identity?:{billingName:string;cpfCnpj:string}){
 const p=await commercialFetch("/api/commercial",db,{method:"POST",body:JSON.stringify({action:create?"payBundle":"recoverBundle",operationId,...identity})});
 if(!p||typeof p!=="object"||!("operationId" in p)||p.operationId!==operationId||!("state" in p)||!["confirmed","pending","reserved","scheduled","reconciling"].includes(String(p.state))||!("pix" in p))throw Error("COMMERCIAL_PAYMENT_INVALID");
 const x=p.pix;
 if(x!==null&&(!validPixQr(x)||!("id" in x)||typeof x.id!=="string"||!/^pay_[a-zA-Z0-9_]+$/.test(x.id)||!("amountCents" in x)||!Number.isSafeInteger(x.amountCents)||Number(x.amountCents)<1||!("dueOn" in x)||typeof x.dueOn!=="string"))throw Error("COMMERCIAL_PIX_INVALID");
 return {state:String(p.state),pix:x as PixPayment|null};
}
export async function cancelPlan(db:SupabaseClient,operationId:string,reason:string){
 const p=await commercialFetch("/api/commercial",db,{method:"POST",body:JSON.stringify({action:"cancelPlan",operationId,reason,confirmed:true})});
 if(!p||typeof p!=="object"||!("request" in p))throw Error("COMMERCIAL_CANCEL_INVALID");
 return p;
}
export async function invoices(db:SupabaseClient){
 const p=await commercialFetch("/api/billing/account?canonical=1",db);
 if(!p||typeof p!=="object"||!("finance" in p)||!p.finance||typeof p.finance!=="object"||!("invoices" in p.finance))throw Error("COMMERCIAL_INVOICE_INVALID");
 return parseInvoices(p.finance.invoices);
}

export async function merchantFinance(db:SupabaseClient){return parseMerchantFinance(await commercialFetch("/api/billing/account?canonical=1",db));}

export type LifetimeSelection={required:boolean;mode:"catalog"|"storefront"|null;status:"none"|"pending"|"active"|"legacy"|"revoked"};
function lifetimeSelection(payload:unknown):LifetimeSelection{
 const v=payload&&typeof payload==="object"&&"selection" in payload?payload.selection:null;
 if(!v||typeof v!=="object"||!("required" in v)||typeof v.required!=="boolean"||
    !("mode" in v)||(v.mode!==null&&v.mode!=="catalog"&&v.mode!=="storefront")||
    !("status" in v)||!["none","pending","active","legacy","revoked"].includes(String(v.status)))
   throw Error("LIFETIME_SELECTION_INVALID");
 return v as LifetimeSelection;
}
export async function getLifetimeSelection(db:SupabaseClient){
 return lifetimeSelection(await commercialFetch("/api/commercial?view=lifetimeStatus",db));
}
export async function requestLifetimePlan(db:SupabaseClient,mode:"catalog"|"storefront"){
 return lifetimeSelection(await commercialFetch("/api/commercial",db,{method:"POST",body:JSON.stringify({action:"lifetimeRequest",mode})}));
}
