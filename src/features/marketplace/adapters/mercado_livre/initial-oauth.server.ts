import {MarketplaceFault} from "../../contract.ts";
import {providerJson,record} from "../../provider-protocol.server.ts";
import {mercadoLivreAuthorize,mercadoLivreMeRequest,mercadoLivreToken,mercadoLivreTokenRequest,verifyMercadoLivreIdentity,type MercadoLivreApp} from "./oauth.server.ts";
import {createInitialMercadoLivreOAuth} from "../../oauth-initial.server.ts";
import type {InitialOAuthPorts} from "../../oauth-initial-contract.ts";

/** Prepared composition only. No call site in HTTP routes or production.
 * App approval and dedicated sandbox seller must be confirmed separately. */
export function mercadoLivreInitialOAuth(app:MercadoLivreApp,ports:InitialOAuthPorts,
 send:(request:Request)=>Promise<Response>,sandboxAppApproved:()=>boolean,now=Date.now){
 return createInitialMercadoLivreOAuth({ports,now,sandboxAppApproved,
  authorize:(state,verifier)=>mercadoLivreAuthorize(app,state,verifier),
  async exchange(code,verifier){
   const pair=mercadoLivreToken(await providerJson(mercadoLivreTokenRequest(app,{kind:"code",code,verifier}),send,true));
   const me=record(await providerJson(mercadoLivreMeRequest(pair.access_token),send));
   const accountId=verifyMercadoLivreIdentity(me,pair.user_id);
   if(!Array.isArray(me.tags)||!me.tags.includes("test_user"))throw new MarketplaceFault("CONNECTION_DENIED");
   return {accountId,access_token:pair.access_token,refresh_token:pair.refresh_token,expires_in:pair.expires_in};
  },
 });
}
