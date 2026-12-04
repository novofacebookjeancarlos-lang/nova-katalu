import {seal,unseal,type CommerceProvider} from "./oauth-crypto.server.ts";
import type {MerchantIdentity} from "../security-foundation/merchant-owner-session.server.ts";
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export function sealOAuthAttempt(verifier:string,identity:MerchantIdentity,shop:string,provider:CommerceProvider){
 return seal(JSON.stringify({verifier,...identity}),shop,provider);
}
export function unsealOAuthAttempt(ciphertext:string,shop:string,provider:CommerceProvider):({verifier:string}&MerchantIdentity)|null{
 try{
  const data=JSON.parse(unseal(ciphertext,shop,provider));
  if(typeof data.verifier!=="string"||!/^[A-Za-z0-9_-]{43,128}$/.test(data.verifier)||
     typeof data.actor!=="string"||!uuid.test(data.actor)||typeof data.sessionId!=="string"||!uuid.test(data.sessionId))return null;
  return {verifier:data.verifier,actor:data.actor,sessionId:data.sessionId};
 }catch{return null;}
}
