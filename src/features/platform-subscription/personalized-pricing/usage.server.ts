import type {SupabaseClient} from "@supabase/supabase-js";
import type {PlanUsage} from "./usage.ts";
export async function planUsage(db:SupabaseClient,shop:string):Promise<PlanUsage>{
 const {data,error}=await db.rpc("personalized_plan_usage",{shop});
 if(error||!data||!Number.isSafeInteger(data.products)||!Number.isSafeInteger(data.photos)||data.products<0||data.photos<0)throw Error("PLAN_USAGE_UNAVAILABLE");
 return {products:data.products,photos:data.photos};
}
