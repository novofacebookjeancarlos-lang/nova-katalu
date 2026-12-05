import type {SupabaseClient} from "@supabase/supabase-js";
import {parseCommercialDecision,type CommercialDecision,type CommercialOperation} from "./operation-contract.ts";

const unavailable:CommercialDecision={allowed:false,code:"COMMERCIAL_NOT_READY",revision:null,limits:null};

/** Always read the current database revision; no local plan/upgrade state or cache. */
export async function readOperationalDecision(db:SupabaseClient,shop:string,operation:CommercialOperation):Promise<CommercialDecision>{
 if(!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(shop))return unavailable;
 try{
   const {data,error}=await db.rpc("commercial_operational_access",{shop,operation});
   if(error)return unavailable;
   return parseCommercialDecision(data,shop,operation);
 }catch{return unavailable;}
}
