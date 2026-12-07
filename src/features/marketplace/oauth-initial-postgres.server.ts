import type {SupabaseClient} from "@supabase/supabase-js";
import {merchantSessionActive} from "../security-foundation/merchant-owner-session.server.ts";
import {readOperationalDecision} from "../commerce/operational-authority.ts";
import type {CommercialOperation} from "../commerce/operation-contract.ts";
import type {InitialOAuthPorts,OAuthAttempt} from "./oauth-initial-contract.ts";

const channel="mercado_livre";
const right="integration.mercado_livre" as CommercialOperation; // current authority denies until approved
const fields="state_hash,nonce_hash,store_id,encrypted_verifier,expires_at,claimed_at";
const unavailable=()=>Error("Autorização de marketplace indisponível.");
/** Adapter for the existing tables. Final RPC is a review-only SQL proposal
 * until separately approved and installed. Missing RPC/rights fail closed. */
export function initialMercadoLivrePorts(db:SupabaseClient):InitialOAuthPorts{
 return {
  async allowed(shop,identity){
   if(!await merchantSessionActive(db,shop,identity))return false;
   const {data,error}=await db.from("stores").select("id").eq("id",shop).eq("owner_id",identity.actor)
     .eq("sales_mode","storefront").is("suspended_at",null).maybeSingle();
   return !error&&!!data&&(await readOperationalDecision(db,shop,right)).allowed;
  },
  async hasConnection(shop){
   const {data,error}=await db.from("commerce_connections").select("store_id").eq("store_id",shop).eq("provider",channel).maybeSingle();
   if(error)throw unavailable();
   return !!data; // do not replace either environment
  },
  async create(a){
   const {error}=await db.from("commerce_oauth_attempts").insert({state_hash:a.stateHash,nonce_hash:a.nonceHash,store_id:a.storeId,
    provider:channel,encrypted_verifier:a.encryptedVerifier,expires_at:a.expiresAt});
   if(error)throw unavailable();
  },
  async find(hash){
   const {data,error}=await db.from("commerce_oauth_attempts").select(fields).eq("state_hash",hash).eq("provider",channel).maybeSingle();
   if(error)throw unavailable();
   if(!data)return null;
   const a:OAuthAttempt={stateHash:data.state_hash,nonceHash:data.nonce_hash,storeId:data.store_id,
    encryptedVerifier:data.encrypted_verifier,expiresAt:data.expires_at,claimedAt:data.claimed_at};
   return a;
  },
  async claim(a,stamp){
   const {data,error}=await db.from("commerce_oauth_attempts").update({claimed_at:stamp}).eq("state_hash",a.stateHash)
     .eq("store_id",a.storeId).eq("provider",channel).eq("nonce_hash",a.nonceHash).eq("encrypted_verifier",a.encryptedVerifier)
     .eq("expires_at",a.expiresAt).is("claimed_at",null).gt("expires_at",stamp).select("state_hash").maybeSingle();
   return !error&&!!data;
  },
  async finalize(c){
   const {data,error}=await db.rpc("marketplace_finish_initial_ml_oauth",{p_shop:c.attempt.storeId,p_actor:c.identity.actor,
    p_session:c.identity.sessionId,p_state:c.attempt.stateHash,p_nonce:c.attempt.nonceHash,p_claimed:c.claimedAt,
    p_account:c.accountId,p_access:c.encryptedAccess,p_refresh:c.encryptedRefresh,p_expires:c.expiresAt});
   return !error&&data===true;
  },
 };
}
