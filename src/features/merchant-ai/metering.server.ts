import type { SupabaseClient } from "@supabase/supabase-js";

type Turn = { id:string; conversation:string; mode:string; purpose:string; prompt:string };
type Budget = { input_budget:number|null; output_budget:number|null };
type Settlement = { ok:boolean; answer:string|null; plan:unknown; object_key:string|null; model_name:string|null; model_usage:object };

/** Existing SQL owns balances, reserve idempotency and settlement. No provider call here. */
export function reserveMeteredTurn(db:SupabaseClient,shop:string,actor:string,turn:Turn,budget:Budget) {
 // Roberto alone verifies a funded balance and reserves a measured operation.
 // The new RPC fails closed while the definitive financial schema is absent.
 return db.rpc("finance_ai_reserve_operation",{shop,actor,req:turn.id,convo:turn.conversation,channel:turn.mode,goal:turn.purpose,content:turn.prompt,...budget});
}
export function finishMeteredTurn(db:SupabaseClient,shop:string,req:string,settlement:Settlement) {
 // Never credit or refund locally: settlement is fenced and owned by Roberto.
 return db.rpc("finance_ai_settle_operation",{shop,req,...settlement});
}
