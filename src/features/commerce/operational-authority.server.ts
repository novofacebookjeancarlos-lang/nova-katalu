import type {SupabaseClient} from "@supabase/supabase-js";
import {commercialMessages,type CommercialOperation,type CommercialDecision} from "./operation-contract.ts";
import {readOperationalDecision} from "./operational-authority.ts";

export const operationalDecision=readOperationalDecision;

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
