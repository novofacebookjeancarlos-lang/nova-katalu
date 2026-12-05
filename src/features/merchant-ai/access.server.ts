import {adminDb} from "../../lib/admin-db.server.ts";
import {publicDb} from "../../lib/supabase.ts";
import {operationalDecision} from "../commerce/operational-authority.server.ts";
export async function access(request:Request,shop:string){
 const token=request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];
 if(!token)return;
 const db=publicDb(token);if(!db)return;
 const {data:{user},error}=await db.auth.getUser(token);
 if(error||!user?.email_confirmed_at)return;
 const {data:owns,error:ownerError}=await db.rpc("owns_store",{store:shop});
 if(ownerError||owns!==true)return;
 const admin=adminDb();
 if(!(await operationalDecision(admin,shop,"ai.consume")).allowed)return;
 const {data:store,error:storeError}=await admin.from("stores").select("id,owner_id,slug,draft,suspended_at,onboarding_step").eq("id",shop).eq("owner_id",user.id).maybeSingle();
 if(storeError||!store||store.suspended_at||store.onboarding_step<6)return;
 return {admin,store,actor:user.id,merchantDb:db};
}
export type Access=NonNullable<Awaited<ReturnType<typeof access>>>;
