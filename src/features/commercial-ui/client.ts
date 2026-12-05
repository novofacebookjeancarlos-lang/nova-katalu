import type {SupabaseClient} from "@supabase/supabase-js";
import {parseCommercialCatalog,parseCommercialState,parseQuote,type CommercialQuote} from "./contracts";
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
export async function quote(db:SupabaseClient,items:Array<{offerId:string;quantity:number}>):Promise<CommercialQuote>{
 const payload=await commercialFetch("/api/commercial",db,{method:"POST",body:JSON.stringify({action:"quote",items})});
 return parseQuote(payload);
}
export async function accept(db:SupabaseClient,q:CommercialQuote,operationId:string){
 const payload=await commercialFetch("/api/commercial",db,{method:"POST",body:JSON.stringify({action:"accept",quoteId:q.quoteId,expectedHash:q.quoteHash,operationId,confirmed:true})});
 if(!payload||typeof payload!=="object"||!("finance" in payload)||payload.finance!=="awaiting_verified_provider_observation")
  throw new Error("COMMERCIAL_ACCEPT_INVALID");
 return payload;
}
export function commercialError(error:unknown){
 if(error instanceof Error&&error.message==="SESSAO_INDISPONIVEL")return "Entre na sua conta e confirme seu e-mail para continuar.";
 // Do not leak SQLSTATE, Supabase errors, API details or stack traces to tenants.
 return userErrorMessage(null,readableError);
}
