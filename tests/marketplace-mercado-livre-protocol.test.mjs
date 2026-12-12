import test from "node:test";
import assert from "node:assert/strict";
import {mercadoLivreAuthorize,mercadoLivreTokenRequest,mercadoLivreToken,mercadoLivreMeRequest,verifyMercadoLivreIdentity} from "../src/features/marketplace/adapters/mercado_livre/oauth.server.ts";
import {mercadoLivreOrderRequest,mercadoLivreListingRequest,mercadoLivreStockRequest,mercadoLivreOrderFacts,mercadoLivreOrderHint} from "../src/features/marketplace/adapters/mercado_livre/read-model.server.ts";
import {providerJson,cents,decimalId} from "../src/features/marketplace/provider-protocol.server.ts";
const app={clientId:"123",clientSecret:"fixture-secret",pkce:true},state="a".repeat(43),verifier="b".repeat(43);
test("ML exact callback and PKCE, credentials only in token POST body",async()=>{
 const url=mercadoLivreAuthorize(app,state,verifier);
 assert.equal(url.origin,"https://auth.mercadolivre.com.br");assert.equal(url.searchParams.get("state"),state);
 assert.equal(url.searchParams.get("code_challenge_method"),"S256");assert.equal(url.searchParams.get("code_challenge").length,43);
 assert.equal(url.searchParams.get("redirect_uri"),"https://app.kataluu.com.br/api/integrations/marketplace/callback/mercado-livre");
 assert(!url.href.includes(app.clientSecret));assert.throws(()=>mercadoLivreAuthorize(app,"weak",verifier));
 const req=mercadoLivreTokenRequest(app,{kind:"code",code:"fixture-code",verifier});
 assert.equal(req.url,"https://api.mercadolibre.com/oauth/token");assert.equal(req.redirect,"error");assert.equal(req.method,"POST");
 const fields=new URLSearchParams(await req.text());assert.equal(fields.get("code_verifier"),verifier);assert.equal(fields.get("grant_type"),"authorization_code");
 assert.equal(fields.get("client_secret"),app.clientSecret);
 const refresh=mercadoLivreTokenRequest(app,{kind:"refresh",refresh:"fixture-refresh"});
 assert.equal(new URLSearchParams(await refresh.text()).get("refresh_token"),"fixture-refresh");
});
test("ML validates token rotation and authenticated Brazilian seller identity",()=>{
 const raw={access_token:"fixture-access",refresh_token:"fixture-refresh",expires_in:21600,user_id:"9007199254740993"};
 assert.equal(mercadoLivreToken(raw).user_id,raw.user_id);
 assert.throws(()=>mercadoLivreToken(raw,"123"));assert.throws(()=>mercadoLivreToken({...raw,user_id:9007199254740992}));
 assert.throws(()=>mercadoLivreToken({...raw,refresh_token:""}));assert.throws(()=>mercadoLivreToken({...raw,expires_in:0}));
 assert.equal(verifyMercadoLivreIdentity({id:raw.user_id,site_id:"MLB"},raw.user_id),raw.user_id);
 assert.throws(()=>verifyMercadoLivreIdentity({id:raw.user_id,site_id:"MLA"},raw.user_id));
 assert.equal(mercadoLivreMeRequest("fixture-access").headers.get("Authorization"),"Bearer fixture-access");
});
test("ML safe fixed reads, order facts without buyer PII, no automatic stock decision",()=>{
 assert.equal(mercadoLivreOrderRequest("fixture-access","55").url,"https://api.mercadolibre.com/orders/55");
 assert.throws(()=>mercadoLivreListingRequest("fixture-access","https://untrusted.invalid"));
 assert.equal(mercadoLivreStockRequest("fixture-access","MLBU123").url,"https://api.mercadolibre.com/user-products/MLBU123/stock");
 const order={id:"55",seller:{id:"123"},buyer:{email:"fixture@example.invalid"},currency_id:"BRL",status:"paid",date_last_updated:"2026-12-07T12:00:00Z",total_amount:19.98,
  order_items:[{item:{id:"MLB123",variation_id:null},currency_id:"BRL",quantity:2,unit_price:9.99}],tags:["fraud_risk_detected"]};
 const fact=mercadoLivreOrderFacts(order,"123","55");assert.equal(fact.totalCents,1998);assert.equal(fact.lines[0].unitPriceCents,999);assert.equal(fact.risk,true);
 assert(!JSON.stringify(fact).includes("fixture@example.invalid"));assert.equal(fact.state,undefined);
 assert.throws(()=>mercadoLivreOrderFacts(order,"456","55"));assert.throws(()=>mercadoLivreOrderFacts({...order,currency_id:"USD"},"123","55"));
 assert.deepEqual(mercadoLivreOrderHint({topic:"orders_v2",application_id:123,user_id:123,resource:"/orders/55"},"123"),{accountId:"123",orderId:"55"});
 assert.throws(()=>mercadoLivreOrderHint({topic:"orders_v2",application_id:123,user_id:123,resource:"https://untrusted.invalid/orders/55"},"123"));
});
test("shared protocol rejects lossy IDs and fractional cents, bounded JSON and ambiguous writes",async()=>{
 assert.throws(()=>decimalId(9007199254740992));assert.equal(decimalId("9007199254740993"),"9007199254740993");assert.throws(()=>cents("1.001"));
 const req=mercadoLivreMeRequest("fixture-access");
 assert.deepEqual(await providerJson(req,async()=>Response.json({id:123})),{id:123});
 await assert.rejects(providerJson(req,async()=>new Response("x".repeat(1024*1024+1))),{code:"INVALID_PROVIDER_DATA"});
 await assert.rejects(providerJson(req,async()=>{throw Error("secret fixture");},true),{code:"AMBIGUOUS_WRITE"});
 await assert.rejects(providerJson(req,async()=>new Response(null,{status:429})),{code:"RATE_LIMIT"});
});
