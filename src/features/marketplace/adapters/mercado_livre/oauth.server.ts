import {createHash} from "node:crypto";
import {marketplaceRedirectUri} from "../../oauth-callback.server.ts";
import {bearer,decimalId,identityMismatch,record,stateValue,textField,tokenPair} from "../../provider-protocol.server.ts";

const redirect=marketplaceRedirectUri("mercado_livre");
const tokenEndpoint="https://api.mercadolibre.com/oauth/token";
export type MercadoLivreApp=Readonly<{clientId:string;clientSecret:string;pkce:boolean}>;

/** PKCE is mandatory whenever enabled in the app console. State always mandatory here. */
export function mercadoLivreAuthorize(app:MercadoLivreApp,state:string,verifier:string):URL{
  const url=new URL("https://auth.mercadolivre.com.br/authorization");
  url.search=new URLSearchParams({response_type:"code",client_id:decimalId(app.clientId),redirect_uri:redirect,state:stateValue(state)}).toString();
  if(app.pkce){
    url.searchParams.set("code_challenge",createHash("sha256").update(stateValue(verifier)).digest("base64url"));
    url.searchParams.set("code_challenge_method","S256");
  }
  return url;
}
type Grant={kind:"code";code:string;verifier:string}|{kind:"refresh";refresh:string};
export function mercadoLivreTokenRequest(app:MercadoLivreApp,grant:Grant):Request{
  const data=new URLSearchParams({client_id:decimalId(app.clientId),client_secret:textField(app.clientSecret),
    grant_type:grant.kind==="code"?"authorization_code":"refresh_token"});
  if(grant.kind==="code"){
    data.set("code",textField(grant.code,2048));data.set("redirect_uri",redirect);
    if(app.pkce)data.set("code_verifier",stateValue(grant.verifier));
  }else data.set("refresh_token",textField(grant.refresh));
  return new Request(tokenEndpoint,{method:"POST",headers:{Accept:"application/json","Content-Type":"application/x-www-form-urlencoded"},
    body:data,redirect:"error",signal:AbortSignal.timeout(15000)});
}
export function mercadoLivreToken(value:unknown,expectedAccount?:string){
  const data=record(value),user_id=decimalId(data.user_id);
  if(expectedAccount!==undefined&&user_id!==decimalId(expectedAccount))throw identityMismatch();
  return {...tokenPair(data,data.expires_in),user_id};
}
export function mercadoLivreMeRequest(access:string){
  return new Request("https://api.mercadolibre.com/users/me",{headers:bearer(access),redirect:"error",signal:AbortSignal.timeout(15000)});
}
export function verifyMercadoLivreIdentity(value:unknown,account:string){
  const user=record(value),id=decimalId(user.id);
  if(id!==decimalId(account)||user.site_id!=="MLB")throw identityMismatch();
  return id;
}
