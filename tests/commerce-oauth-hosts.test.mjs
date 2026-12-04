import {test} from "node:test";
import assert from "node:assert/strict";
import {allowedOAuthStart,oauthCallbackAction,oauthAppCallback,oauthNonceCookie} from "../src/features/commerce/oauth-hosts.ts";
const root="https://kataluu.com.br",app="https://app.kataluu.com.br";
test("authorization started on app returns to registered root then finishes on app with host-only nonce",()=>{
 assert.equal(allowedOAuthStart(app,root),true);
 assert.equal(oauthCallbackAction(root,root,false),"bridge");
 assert.equal(oauthCallbackAction(app,root,true),"finish");
 assert.equal(oauthCallbackAction(app,root,false),"reject");
 assert.equal(oauthCallbackAction(root,root,true),"finish");
 const cookie=oauthNonceCookie("fixture",600);
 assert.match(cookie,/^__Host-kat_oauth_nonce=fixture; Path=\/; Secure; HttpOnly; SameSite=Lax/);
 assert.doesNotMatch(cookie,/Domain=/i);
 const target=oauthAppCallback(new URL(root+"/api/integrations/callback?state=fixture&code=test&next=https://evil.test"));
 assert.equal(target.origin,app);assert.equal(target.pathname,"/api/integrations/callback");
 assert.equal(target.searchParams.get("code"),"test");assert.equal(target.searchParams.has("next"),false);
});
test("tenant and foreign origins cannot start or finish another merchant authorization",()=>{
 for(const origin of ["https://loja.kataluu.com.br","https://evil.test","http://app.kataluu.com.br"]){
 assert.equal(allowedOAuthStart(origin,root),false);assert.equal(oauthCallbackAction(origin,root,true),"reject");
 }
 assert.equal(oauthCallbackAction(app,"https://other.example.test",true),"reject");
});
