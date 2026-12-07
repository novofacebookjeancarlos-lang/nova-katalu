import {timingSafeEqual} from "node:crypto";
import {randomState,stateDigest,seal,unseal} from "../commerce/oauth-crypto.server.ts";
import type {MerchantIdentity} from "../security-foundation/merchant-owner-session.server.ts";
import {marketplaceRedirectUri} from "./oauth-callback.server.ts";
import {marketplaceFault, type InitialOAuthPorts, type OAuthAttempt, type VerifiedOAuthToken} from "./oauth-initial-contract.ts";
import {stateValue,textField,integer,decimalId} from "./provider-protocol.server.ts";

const channel="mercado_livre" as const;
const ttl=600_000;
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const denied=()=>marketplaceFault("CONNECTION_DENIED");
type Bound={purpose:"marketplace-initial-oauth";environment:"sandbox";stateHash:string;verifier:string;actor:string;sessionId:string;storeId:string};
type Dependencies={
 ports:InitialOAuthPorts;
 now:()=>number;
 /** Explicit deployment approval. The production registry does not supply this. */
 sandboxAppApproved:()=>boolean;
 authorize:(state:string,verifier:string)=>URL;
 exchange:(code:string,verifier:string)=>Promise<VerifiedOAuthToken>;
};
function sameDigest(a:string,b:string){
 return /^[a-f0-9]{64}$/.test(a)&&/^[a-f0-9]{64}$/.test(b)&&timingSafeEqual(Buffer.from(a,"hex"),Buffer.from(b,"hex"));
}
function openAttempt(attempt:OAuthAttempt,hash:string):Bound{
 try{
  const v=JSON.parse(unseal(attempt.encryptedVerifier,attempt.storeId,channel)) as Bound;
  if(v.purpose!=="marketplace-initial-oauth"||v.environment!=="sandbox"||
    !sameDigest(v.stateHash,hash)||v.storeId!==attempt.storeId||!uuid.test(v.actor)||!uuid.test(v.sessionId))throw denied();
  stateValue(v.verifier);
  return v;
 }catch{throw denied();}
}
export const marketplaceNonceName="__Host-kat_marketplace_nonce";
export const marketplaceNonceCookie=(nonce:string,age:number)=>marketplaceNonceName+"="+nonce+"; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age="+age;

export function createInitialMercadoLivreOAuth(deps:Dependencies){
 const authorized=async(shop:string,identity:MerchantIdentity)=>deps.sandboxAppApproved()&&uuid.test(shop)&&
   uuid.test(identity.actor)&&uuid.test(identity.sessionId)&&await deps.ports.allowed(shop,identity);
 return {
  async begin(shop:string,identity:MerchantIdentity){
   if(!await authorized(shop,identity)||await deps.ports.hasConnection(shop))throw denied();
   const state=randomState(),nonce=randomState(),verifier=randomState(),hash=stateDigest(state);
   const expiresAt=new Date(deps.now()+ttl).toISOString();
   const bound:Bound={purpose:"marketplace-initial-oauth",environment:"sandbox",stateHash:hash,verifier,storeId:shop,...identity};
   const url=deps.authorize(state,verifier);
   if(url.origin!=="https://auth.mercadolivre.com.br"||url.pathname!=="/authorization"||
     url.searchParams.get("state")!==state||url.searchParams.get("redirect_uri")!==marketplaceRedirectUri(channel))throw denied();
   await deps.ports.create({stateHash:hash,nonceHash:stateDigest(nonce),storeId:shop,
     encryptedVerifier:seal(JSON.stringify(bound),shop,channel),expiresAt,claimedAt:null});
   return {authorizeUrl:url.href,cookie:marketplaceNonceCookie(nonce,600)};
  },
  async complete(request:Request){
   if(!deps.sandboxAppApproved())throw denied();
   const url=new URL(request.url);
   if(request.method!=="GET"||url.origin+url.pathname!==marketplaceRedirectUri(channel)||url.username||url.password||url.hash||
     url.searchParams.has("error")||url.searchParams.getAll("state").length!==1||url.searchParams.getAll("code").length!==1)throw denied();
   const state=stateValue(url.searchParams.get("state")),code=textField(url.searchParams.get("code"),2048);
   const cookies=(request.headers.get("cookie")??"").split(";").map(x=>x.trim()).filter(x=>x.startsWith(marketplaceNonceName+"="));
   if(cookies.length!==1)throw denied();
   const nonce=stateValue(cookies[0].slice(marketplaceNonceName.length+1)),hash=stateDigest(state),nonceHash=stateDigest(nonce);
   const attempt=await deps.ports.find(hash);
   if(!attempt||attempt.claimedAt||!sameDigest(attempt.stateHash,hash)||!sameDigest(attempt.nonceHash,nonceHash)||
      !Number.isFinite(Date.parse(attempt.expiresAt))||Date.parse(attempt.expiresAt)<=deps.now())throw denied();
   const bound=openAttempt(attempt,hash),identity={actor:bound.actor,sessionId:bound.sessionId};
   if(!await authorized(attempt.storeId,identity)||await deps.ports.hasConnection(attempt.storeId))throw denied();
   const claimedAt=new Date(deps.now()).toISOString();
   if(!await deps.ports.claim(attempt,claimedAt))throw denied(); // irreversible single-use claim
   const token=await deps.exchange(code,bound.verifier); // no retries on an ambiguous code exchange
   if(!await authorized(attempt.storeId,identity)||Date.parse(attempt.expiresAt)<=deps.now())throw denied();
   const accountId=decimalId(token.accountId),access=textField(token.access_token),refresh=textField(token.refresh_token);
   const expiresAt=new Date(deps.now()+integer(token.expires_in,1,315360000)*1000).toISOString();
   // No upsert/replacement; the persistence port must recheck session, rights,
   // claim and ownership atomically. Never return a token to the browser.
   if(!await deps.ports.finalize({attempt,claimedAt,identity,accountId,
     encryptedAccess:seal(access,attempt.storeId,channel),encryptedRefresh:seal(refresh,attempt.storeId,channel),expiresAt}))throw denied();
   return {connected:true as const,cookie:marketplaceNonceCookie("",0)};
  },
 };
}
