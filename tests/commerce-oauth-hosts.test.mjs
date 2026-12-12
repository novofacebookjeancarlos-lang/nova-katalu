import {test} from "node:test";
import assert from "node:assert/strict";
import {allowedOAuthStart,oauthCallbackAction,oauthAppCallback,oauthNonceCookie,oauthPanelReturn} from "../src/features/commerce/oauth-hosts.ts";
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

test("OAuth outcomes always return to the first-party merchant panel and preserve the status",()=>{
 for(const origin of [root,app]){
  const success=oauthPanelReturn(origin,"ok");
  assert.equal(success.origin,app);assert.equal(success.pathname,"/");
  assert.equal(success.searchParams.get("secao"),"loja-integracoes");
  assert.equal(success.searchParams.get("conexao"),"ok");
  assert.equal(success.searchParams.has("motivo"),false);
  const replay=oauthPanelReturn(origin,"pendente");
  assert.equal(replay.origin,app);assert.equal(replay.searchParams.get("conexao"),"pendente");
  assert.equal(replay.searchParams.has("code"),false);
  const failure=oauthPanelReturn(origin,"erro","save");
  assert.equal(failure.searchParams.get("motivo"),"save");
 }
 assert.equal(oauthPanelReturn("https://preview.example.test","ok").pathname,"/painel");
});
