import type { SupabaseClient } from "@supabase/supabase-js";
import { verifiedTokenSessionId } from "../storefront-checkout/session-identity.server.ts";

export type MerchantIdentity = { actor: string; sessionId: string };
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export async function verifyMerchantIdentity(db:SupabaseClient,token:string):Promise<MerchantIdentity|null>{
 const {data,error}=await db.auth.getUser(token);
 if(error||!data.user?.email_confirmed_at)return null;
 const actor=data.user.id;
 const sessionId=verifiedTokenSessionId(token,actor);
 return sessionId?{actor,sessionId}:null;
}

/** Existing service-only RPC checks current owner, live session, blocks and suspension. */
export async function merchantSessionActive(db:SupabaseClient,shop:string,identity:MerchantIdentity):Promise<boolean>{
 if(!uuid.test(shop)||!uuid.test(identity.actor)||!uuid.test(identity.sessionId))return false;
 const checked=await db.rpc("storefront_verify_owner_session",{p_store:shop,p_user:identity.actor,p_session:identity.sessionId});
 return !checked.error&&checked.data===true;
}

/** User-context ownership adds the effective Control access predicate, not a JWT-only check. */
export async function verifyMerchantOwner(db:SupabaseClient,merchantDb:SupabaseClient|null,shop:string,identity:MerchantIdentity):Promise<boolean>{
 if(!merchantDb)return false;
 const [active,owner]=await Promise.all([merchantSessionActive(db,shop,identity),merchantDb.rpc("owns_store",{store:shop})]);
 return active&&!owner.error&&owner.data===true;
}
