import {unsealOAuthAttempt} from "./oauth-attempt.server";
import {merchantSessionActive} from "../security-foundation/merchant-owner-session.server";
import { oauthNonceName, oauthNonceCookie, oauthCallbackAction, oauthAppCallback, oauthPanelReturn, allowedOAuthStart } from "./oauth-hosts";
import { timingSafeEqual } from "node:crypto";
import { adminDb } from "../../lib/admin-db.server";
import { stateDigest, seal, commerceProviders, type CommerceProvider } from "./oauth-crypto.server";
import { exchangeAuthorizationCode, providerConfig, providerEnvironment, verifiedProviderUserId, validMerchantPublicKey, OAuthProviderError } from "./oauth-providers.server";

import type { OAuthFailure } from "./oauth-feedback";
import {operationalDecision} from "./operational-authority.server.ts";

const back = (request: Request, successful = false, failure:OAuthFailure="expired", clearNonce=false) => new Response(null, {
  status: 303,
  headers: {
    Location: oauthPanelReturn(new URL(request.url).origin,successful?"ok":"erro",failure).toString(),
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    ...(clearNonce?{"Set-Cookie":oauthNonceCookie("",0)}:{}),
  },
});
const pending = (request:Request) => new Response(null,{status:303,headers:{
  Location:oauthPanelReturn(new URL(request.url).origin,"pendente").toString(),
  "Cache-Control":"no-store","Referrer-Policy":"no-referrer",
}});


export async function integrationCallback(request:Request){
    if (process.env.ENABLE_COMMERCE_OAUTH !== "true") return back(request,false,"config");
    const url = new URL(request.url);
    if(url.searchParams.has("error"))return back(request,false,"denied");
    const state = url.searchParams.get("state") ?? "";
    const code = url.searchParams.get("code") ?? "";
    if (!/^[\w-]{30,200}$/.test(state) || !code || code.length > 2048)
      return back(request);
    const nonce = request.headers.get("cookie")?.split(";")
      .map(part => part.trim()).find(part => part.startsWith(oauthNonceName+"="))
      ?.slice(oauthNonceName.length+1) ?? "";

    const db = adminDb();
    const { data: attempt, error } = await db.from("commerce_oauth_attempts")
      .select("store_id,provider,nonce_hash,claimed_at,expires_at,encrypted_verifier")
      .eq("state_hash", stateDigest(state)).maybeSingle();
    if (error || !attempt || !commerceProviders.includes(attempt.provider as CommerceProvider) ||
        new Date(attempt.expires_at).getTime() <= Date.now()) return back(request);
    const digest = Buffer.from(stateDigest(nonce), "hex");
    const stored = Buffer.from(attempt.nonce_hash, "hex");
    const nonceMatches=/^[\w-]{30,200}$/.test(nonce)&&digest.length===stored.length&&timingSafeEqual(digest,stored);

    let phase:OAuthFailure="config";
    try {
      const provider = attempt.provider as CommerceProvider;
      const config = providerConfig(provider);
      const action=oauthCallbackAction(url.origin,new URL(config.redirectUri).origin,nonceMatches);
      // A repeated navigation must not exchange the single-use code again or
      // erase another callback's nonce. It can only show the real stored status.
      if(attempt.claimed_at&&allowedOAuthStart(url.origin,new URL(config.redirectUri).origin))return pending(request);
      if(action==="bridge")return new Response(null,{status:303,headers:{Location:oauthAppCallback(url).toString(),"Cache-Control":"no-store","Referrer-Policy":"no-referrer"}});
      if(action!=="finish"){console.warn("commerce_oauth_callback_rejected",{provider,stage:"nonce_or_origin"});return back(request);}
      const { data: claimed, error: claimError } = await db.from("commerce_oauth_attempts")
        .update({ claimed_at: new Date().toISOString() })
        .eq("state_hash", stateDigest(state)).is("claimed_at", null)
        .gt("expires_at", new Date().toISOString()).select("state_hash").maybeSingle();
      if (claimError) return back(request,false,"save");
      if (!claimed) return pending(request);
      phase="config";
      const bound=unsealOAuthAttempt(attempt.encrypted_verifier,attempt.store_id,provider);
      if(!bound||!await merchantSessionActive(db,attempt.store_id,bound)){console.warn("commerce_oauth_callback_rejected",{provider,stage:"initial_session"});return back(request,false,"store",true);}
      const verifier=bound.verifier;
      const {data:store,error:storeError}=await db.from("stores").select("id").eq("id",attempt.store_id).eq("sales_mode","storefront").is("suspended_at",null).maybeSingle();
      if(storeError||!store)return back(request,false,"store",true);
      const right=await operationalDecision(db,attempt.store_id,provider==="mercadopago"?"integration.mercadopago":"integration.melhorenvio");
      if(!right.allowed){console.warn("commerce_oauth_callback_rejected",{provider,stage:"initial_right",decision:right.code});return back(request,false,"store",true);}
      phase="token";
      const response = await exchangeAuthorizationCode(provider, code, verifier);
      phase="identity";
      const accountId = await verifiedProviderUserId(provider,response);
      const expiresAt = new Date(Date.now() + response.expires_in * 1000).toISOString();
      phase="save";
      // Both authorities are rechecked after provider I/O; run together to shorten
      // the callback window. A denial or missing proof still fails closed.
      const [sessionValid,finalRight]=await Promise.all([
        merchantSessionActive(db,attempt.store_id,bound),
        operationalDecision(db,attempt.store_id,provider==="mercadopago"?"integration.mercadopago":"integration.melhorenvio"),
      ]);
      if(!sessionValid||!finalRight.allowed){
        console.warn("commerce_oauth_callback_rejected",{provider,stage:"final_authority",sessionValid,decision:finalRight.code});
        return back(request,false,finalRight.code==="COMMERCIAL_NOT_READY"?"save":"store",true);
      }
      const { error: saveError } = await db.from("commerce_connections").upsert({
        store_id: attempt.store_id,
        provider,
        environment:providerEnvironment(provider),
        encrypted_access: seal(response.access_token, attempt.store_id, provider),
        encrypted_refresh: seal(response.refresh_token, attempt.store_id, provider),
        expires_at: expiresAt,
        provider_user_id: accountId,
        provider_public_key: provider==="mercadopago"?validMerchantPublicKey(response.public_key):null,
        connected_at: new Date().toISOString(),
        refresh_started_at: null,
      }, { onConflict: "store_id,provider" });
      if (saveError) throw saveError;
      return back(request,true,"expired",true);
    } catch(error) {
      const status=error instanceof OAuthProviderError?error.status:undefined;
      const reason:OAuthFailure=phase==="token"&&(status===401||status===403)?"credentials":phase;
      // Never log callback URL, authorization code, provider response, or credentials.
      console.warn("commerce_oauth_failed",{provider:attempt.provider,stage:phase,status:status??null,detail:error instanceof OAuthProviderError?error.detail:"unexpected"});
      return back(request,false,reason,true);
    }
}
