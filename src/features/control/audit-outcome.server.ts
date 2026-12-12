import type { SupabaseClient } from "@supabase/supabase-js";
import type { VerifiedControlSession } from "./admin-session.server";
type Operation = "invite"|"edit_name"|"edit_email"|"reset_password"|"suspend"|"reactivate"|"revoke_sessions"|"delete"|"reconcile_payment"|"edit_store";
export function auditAccountOutcome(db:SupabaseClient,session:VerifiedControlSession,input:{target:string|null;operation:Operation;reason:string;outcome:"requested"|"completed"|"failed"}){
 return db.rpc("control_account_log_verified",{...input,actor:session.user.id,session_id:session.sessionId,token_exp:session.expiresAt});
}
