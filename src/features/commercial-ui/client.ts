import type {SupabaseClient} from "@supabase/supabase-js";
import {parseCommercialCatalog,parseCommercialState,parseQuote,parseInvoices,parseMerchantFinance,type CommercialQuote} from "./contracts";
import {validPixQr,type PixPayment} from "../platform-subscription/pix-payment";
import {userErrorMessage} from "../../lib/user-errors";

const readableError="Não foi possível consultar as condições comerciais. Recarregue a página e tente novamente. Se continuar, procure o suporte.";
async function commercialFetch(path:string,db?:SupabaseClient,init?:RequestInit){
 const headers=new Headers(init?.headers);
 if(db){
  const {data,error}=await db.auth.getSession();
  if(error||!data.session)throw new Error("SESSAO_INDISPONIVEL");
  headers.set("Authorization",`Bearer ${data.session.access_token}`);
 }
 if(init?.body)headers.set("Content-Type","application/json");
 const response=await fetch(path,{...init,headers,cache:"no-store"});
 if(!response.ok)throw new Error("COMMERCIAL_HTTP_"+response.status);
 return response.json() as Promise<unknown>;
}
export async function catalog(db?:SupabaseClient){
 const payload=await commercialFetch("/api/commercial?view=catalog",db);
 return parseCommercialCatalog(payload);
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
export function commercialError(error:unknown){
 if(error instanceof Error&&error.message==="COMMERCIAL_EXPLICIT_SCHEDULE_REQUIRED")return "O valor proporcional não atinge o mínimo do provedor. Escolha expressamente a próxima renovação para solicitar outra cotação.";
 if(error instanceof Error&&error.message==="SESSAO_INDISPONIVEL")return "Entre na sua conta e confirme seu e-mail para continuar.";
 // Do not leak SQLSTATE, Supabase errors, API details or stack traces to tenants.
 return userErrorMessage(null,readableError);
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
