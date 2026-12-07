import test from "node:test";
import assert from "node:assert/strict";
import {mercadoLivreInitialOAuth} from "../src/features/marketplace/adapters/mercado_livre/initial-oauth.server.ts";
import {unseal} from "../src/features/commerce/oauth-crypto.server.ts";
const shop="00000000-0000-4000-8000-000000000001",actor="00000000-0000-4000-8000-000000000002",sessionId="00000000-0000-4000-8000-000000000003";
const identity={actor,sessionId},app={clientId:"123",clientSecret:"fixture-secret",pkce:true};
const target="https://app.kataluu.com.br/api/integrations/marketplace/callback/mercado-livre";
process.env.INTEGRATIONS_ENCRYPTION_KEY=Buffer.alloc(32,7).toString("base64");
function setup(){
 let attempt,connection,now=1700000000000,allowed=true,approved=true,seller=true,calls=0;
 const ports={allowed:async(s,i)=>allowed&&s===shop&&i.actor===actor&&i.sessionId===sessionId,
  hasConnection:async()=>!!connection,create:async(a)=>{attempt=a;},find:async(h)=>attempt?.stateHash===h?{...attempt}:null,
  claim:async(a,stamp)=>{if(!attempt||attempt.claimedAt||a.stateHash!==attempt.stateHash)return false;attempt={...attempt,claimedAt:stamp};return true;},
  finalize:async(c)=>{if(!allowed||connection||!attempt||attempt.claimedAt!==c.claimedAt)return false;connection=c;attempt=undefined;return true;}};
 const flow=mercadoLivreInitialOAuth(app,ports,async req=>{
  calls++;
  if(new URL(req.url).pathname==="/oauth/token")return Response.json({access_token:"fixture-access",refresh_token:"fixture-refresh",expires_in:3600,user_id:123});
  return Response.json({id:123,site_id:"MLB",tags:seller?["test_user"]:[]});
 },()=>approved,()=>now);
 async function begin(){const b=await flow.begin(shop,identity);const state=new URL(b.authorizeUrl).searchParams.get("state");
  return {b,url:target+"?state="+state+"&code=fixture-code",cookie:b.cookie.split(";")[0]};}
 const req=(b,url=b.url,cookie=b.cookie)=>new Request(url,{headers:{cookie}});
 return {flow,begin,req,stats:()=>({attempt,connection,calls}),deny:()=>allowed=false,expire:()=>now+=601000,
  noApp:()=>approved=false,liveSeller:()=>seller=false};
}
test("initial OAuth stores only encrypted verifier and credentials in canonical ports",async()=>{
 const f=setup(),b=await f.begin();assert.match(b.b.cookie,/HttpOnly; SameSite=Lax/);assert(!JSON.stringify(f.stats().attempt).includes("fixture-code"));
 const result=await f.flow.complete(f.req(b));assert.equal(result.connected,true);assert.match(result.cookie,/Max-Age=0/);
 const {connection,calls}=f.stats();assert.equal(calls,2);assert.equal(connection.accountId,"123");
 assert.equal(unseal(connection.encryptedAccess,shop,"mercado_livre"),"fixture-access");
 assert.equal(unseal(connection.encryptedRefresh,shop,"mercado_livre"),"fixture-refresh");
 assert(!JSON.stringify(result).includes("fixture-access"));
 await assert.rejects(f.flow.complete(f.req(b)));await assert.rejects(f.flow.begin(shop,identity));
});
test("wrong nonce, duplicate state, wrong host, expiry and session denial before exchange",async()=>{
 for(const type of ["nonce","duplicate","host","expired","revoked","app"]){
  const f=setup(),b=await f.begin();
  if(type==="expired")f.expire();if(type==="revoked")f.deny();if(type==="app")f.noApp();
  const url=type==="duplicate"?b.url+"&state="+"a".repeat(43):type==="host"?b.url.replace("app.kataluu.com.br","tenant.kataluu.com.br"):b.url;
  const cookie=type==="nonce"?"__Host-kat_marketplace_nonce="+"b".repeat(43):b.cookie;
  await assert.rejects(f.flow.complete(f.req(b,url,cookie)));assert.equal(f.stats().calls,0);
 }
});
test("two concurrent callbacks exchange once; live seller denied without persistence",async()=>{
 const f=setup(),b=await f.begin();
 const result=await Promise.allSettled([f.flow.complete(f.req(b)),f.flow.complete(f.req(b))]);
 assert.equal(result.filter(x=>x.status==="fulfilled").length,1);assert.equal(f.stats().calls,2);
 const live=setup(),l=await live.begin();live.liveSeller();await assert.rejects(live.flow.complete(live.req(l)));
 assert.equal(live.stats().connection,undefined);assert(live.stats().attempt.claimedAt);
 await assert.rejects(live.flow.complete(live.req(l)));assert.equal(live.stats().calls,2);
});
