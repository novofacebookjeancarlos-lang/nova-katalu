import { publicStoreDomain } from "../../lib/host-routing.ts";

const root="https://"+publicStoreDomain;
const app="https://app."+publicStoreDomain;
export const oauthNonceName="__Host-kat_oauth_nonce";
export const oauthNonceCookie=(nonce:string,age:number)=>oauthNonceName+"="+nonce+"; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age="+age;
export function allowedOAuthStart(origin:string,registered:string){
  return origin===registered||(registered===root&&origin===app);
}
/** The fixed, first-party app origin can finish a callback registered on the root.
 * No tenant origin, user-provided destination or shared-domain cookie is allowed. */
export function oauthCallbackAction(origin:string,registered:string,nonceMatches:boolean):"finish"|"bridge"|"reject" {
  if(origin===registered){
    if(nonceMatches)return "finish";
    return registered===root?"bridge":"reject";
  }
  return origin===app&&registered===root&&nonceMatches?"finish":"reject";
}
export function oauthAppCallback(url:URL){
  const target=new URL("/api/integrations/callback",app);
  for(const key of ["state","code"]){const value=url.searchParams.get(key);if(value)target.searchParams.set(key,value);}
  return target;
}

/** OAuth returns to the merchant origin, never the marketing or Control host. */
export function oauthPanelReturn(origin:string,result:"ok"|"erro"|"pendente",reason?:string){
  const target=new URL(origin===root||origin===app?"/":"/painel",origin===root||origin===app?app:origin);
  target.searchParams.set("secao","loja-integracoes");
  target.searchParams.set("conexao",result);
  if(result==="erro"&&reason)target.searchParams.set("motivo",reason);
  return target;
}
