import type {SupabaseClient} from "@supabase/supabase-js";
import {commercialMessages,parseCommercialDecision,type CommercialOperation,type CommercialDecision} from "./operation-contract";

const unavailable:CommercialDecision={allowed:false,code:"COMMERCIAL_NOT_READY",revision:null,limits:null};

/**
 * The only commercial gate used by operational integrations. The SQL function
 * belongs exclusively to Adão and must be transactional with contract changes.
 * Never fall back to merchant_paid_access, legacy subscriptions, a JWT or TTL.
 * Always read again at the start of each mutation; no logout/refresh needed.
 */
export async function operationalDecision(db:SupabaseClient,shop:string,operation:CommercialOperation):Promise<CommercialDecision>{
  if(!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(shop))return unavailable;
  try{
    const {data,error}=await db.rpc("commercial_operational_access",{shop,operation});
    if(error)return unavailable;
    return parseCommercialDecision(data,shop,operation);
  }catch{return unavailable;}
}

export function commercialErrorResponse(decision:CommercialDecision):Response{
  const code=decision.code??"COMMERCIAL_DENIED";
  return Response.json({code,message:commercialMessages[code]},{
    status:code==="COMMERCIAL_NOT_READY"?503:403,
    headers:{"Cache-Control":"private, no-store"},
  });
}

export async function checkCommercialOperation(db:SupabaseClient,shop:string,operation:CommercialOperation):Promise<Response|null>{
  const result=await operationalDecision(db,shop,operation);
  return result.allowed?null:commercialErrorResponse(result);
}
