import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { randomState, stateDigest, seal, unseal, challenge } from "../src/features/commerce/oauth-crypto.server.ts";
import { authorizationUrl, exchangeAuthorizationCode, refreshProviderTokens, providerEnvironment, verifiedProviderUserId, melhorEnvioUserAgent, OAuthProviderError, melhorEnvioAccountId, parseMelhorEnvioAccountId } from "../src/features/commerce/oauth-providers.server.ts";

const shop = "10000000-0000-4000-8000-000000000001";
const other = "10000000-0000-4000-8000-000000000002";
const secret = randomBytes(32).toString("base64");
const env = {
  INTEGRATIONS_ENCRYPTION_KEY: secret,
  MP_CLIENT_ID: "111", MP_CLIENT_SECRET: "mp-secret",
  MP_REDIRECT_URI: "https://app.example.test/api/integrations/callback",
  ME_CLIENT_ID: "222", ME_CLIENT_SECRET: "me-secret",
  ME_REDIRECT_URI: "https://app.example.test/api/integrations/callback",
  ME_USER_AGENT: "Katalu Tests (contato@example.test)",
};
const old = Object.fromEntries(Object.keys(env).map(key => [key, process.env[key]]));

test("OAuth: state imprevisível e tokens criptografados por loja e provedor", () => {
  Object.assign(process.env, env);
  try {
    const a = randomState();
    assert.notEqual(randomState(), a);
    assert.equal(stateDigest(a).length, 64);
    assert.equal(challenge(a).length, 43);
    const ciphertext = seal("access_token_super_secreto", shop, "mercadopago");
    assert.ok(!ciphertext.includes("access_token"));
    assert.equal(unseal(ciphertext, shop, "mercadopago"), "access_token_super_secreto");
    assert.throws(() => unseal(ciphertext, other, "mercadopago"));
    assert.throws(() => unseal(ciphertext, shop, "melhorenvio"));
  } finally {
    for (const [key, value] of Object.entries(old)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});

test("OAuth: autorização por provedor e troca de código usam callback estático", async () => {
  Object.assign(process.env, env);
  const originalFetch = globalThis.fetch;
  try {
    const state = randomState();
    const verifier = randomState();
    const mp = new URL(authorizationUrl("mercadopago", state, verifier));
    assert.equal(mp.host, "auth.mercadopago.com");
    assert.equal(mp.searchParams.get("state"), state);
    assert.deepEqual(new Set(mp.searchParams.get("scope")?.split(" ")),new Set(["read","write","offline_access"]));
    assert.equal(mp.searchParams.get("code_challenge"), challenge(verifier));
    const me = new URL(authorizationUrl("melhorenvio", state, verifier));
    assert.equal(me.host, "sandbox.melhorenvio.com.br");
    assert.match(me.searchParams.get("scope") ?? "", /shipping-calculate/);
    globalThis.fetch = async (url, init) => {
      assert.equal(String(url), "https://sandbox.melhorenvio.com.br/oauth/token");
      assert.match(init.headers["User-Agent"], /contato@example.test/);
      const body = JSON.parse(init.body);
      assert.equal(body.code, "test-code");
      assert.equal(body.redirect_uri, env.ME_REDIRECT_URI);
      return Response.json({ access_token: "test-access", refresh_token: "test-refresh", expires_in: 2592000 });
    };
    assert.equal((await exchangeAuthorizationCode("melhorenvio", "test-code", verifier)).refresh_token, "test-refresh");
  } finally {
    globalThis.fetch = originalFetch;
    for (const [key, value] of Object.entries(old)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});

test("OAuth: renovação gira os dois tokens e não expõe credenciais do aplicativo", async () => {
  Object.assign(process.env, env);
  const originalFetch = globalThis.fetch;
  try {
    for (const provider of ["mercadopago", "melhorenvio"]) {
      globalThis.fetch = async (url, init) => {
        const expected = provider === "mercadopago"
          ? "https://api.mercadopago.com/oauth/token"
          : "https://sandbox.melhorenvio.com.br/oauth/token";
        assert.equal(String(url), expected);
        const payload = JSON.parse(init.body);
        assert.equal(payload.grant_type, "refresh_token");
        assert.equal(payload.refresh_token, "old-refresh");
        assert.equal(payload.client_secret, provider === "mercadopago" ? "mp-secret" : "me-secret");
        return Response.json({
          access_token: "new-access",
          refresh_token: "new-refresh",
          expires_in: 7200,
        });
      };
      const tokens = await refreshProviderTokens(provider, "old-refresh");
      assert.equal(tokens.access_token, "new-access");
      assert.equal(tokens.refresh_token, "new-refresh");
    }
    globalThis.fetch = async () => Response.json({
      access_token: "new-access", expires_in: 7200,
    });
    await assert.rejects(refreshProviderTokens("mercadopago", "old-refresh"), /inválida/);
  } finally {
    globalThis.fetch = originalFetch;
    for (const [key, value] of Object.entries(old)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});

test("OAuth de produção exige opt-in e nunca gera token de teste", async () => {
  assert.equal(providerEnvironment("mercadopago",{MP_MODE:"sandbox"}),"sandbox");
  assert.throws(()=>providerEnvironment("mercadopago",{MP_MODE:"production"}),/não autorizado/);
  assert.equal(providerEnvironment("mercadopago",{
    MP_MODE:"production",MP_PRODUCTION_ENABLED:"true",
  }),"production");
  assert.equal(providerEnvironment("melhorenvio",{
    ME_MODE:"production",ME_PRODUCTION_ENABLED:"true",
  }),"production");
  const extra={...env,MP_MODE:"production",MP_PRODUCTION_ENABLED:"true",
    ME_MODE:"production",ME_PRODUCTION_ENABLED:"true"};
  const saved=Object.fromEntries(Object.keys(extra).map(key=>[key,process.env[key]]));
  Object.assign(process.env,extra);
  const originalFetch=globalThis.fetch;
  try {
    assert.equal(new URL(authorizationUrl("melhorenvio","state","verifier")).hostname,
      "melhorenvio.com.br");
    globalThis.fetch=async(url,init)=>{
      assert.equal(String(url),"https://api.mercadopago.com/oauth/token");
      const data=JSON.parse(init.body);
      assert.equal(data.test_token,false);
      return Response.json({access_token:"live-access",refresh_token:"live-refresh",expires_in:7200});
    };
    const token=await exchangeAuthorizationCode("mercadopago","code","verifier");
    assert.equal(token.access_token,"live-access");
    globalThis.fetch=async(url)=>{
      assert.equal(String(url),"https://melhorenvio.com.br/oauth/token");
      return Response.json({access_token:"live-me",refresh_token:"live-me-refresh",expires_in:7200});
    };
    const me=await exchangeAuthorizationCode("melhorenvio","code","verifier");
    assert.equal(me.access_token,"live-me");
  }finally{
    globalThis.fetch=originalFetch;
    for(const [key,value] of Object.entries(saved)){
      if(value===undefined)delete process.env[key];else process.env[key]=value;
    }
  }
});

test("Melhor Envio: identifica a conta via perfil e não confia no user_id opcional do token",async()=>{
 Object.assign(process.env,env);
 const previous=globalThis.fetch;
 try{
  globalThis.fetch=async(url,init)=>{
   assert.equal(String(url),"https://sandbox.melhorenvio.com.br/api/v2/me");
   assert.equal(init.redirect,"manual");assert.equal(init.headers["Content-Type"],"application/json");return Response.json({id:"account-example"});
  };
  const token={access_token:"fixture-access",refresh_token:"fixture-refresh",expires_in:3600};
  assert.equal(await verifiedProviderUserId("melhorenvio",token),"account-example");
  await assert.rejects(verifiedProviderUserId("mercadopago",token),/identificada/);
  assert.equal(await verifiedProviderUserId("mercadopago",{...token,user_id:123}),"123");
 }finally{globalThis.fetch=previous;for(const [key,value] of Object.entries(old)){if(value===undefined)delete process.env[key];else process.env[key]=value;}}
});

test("Melhor Envio: contato simples vira User-Agent com nome da plataforma",()=>{
 assert.equal(melhorEnvioUserAgent("suporte@example.test"),"Katalu (suporte@example.test)");
 assert.equal(melhorEnvioUserAgent("Katalu Tests (contato@example.test)"),"Katalu Tests (contato@example.test)");
 assert.throws(()=>melhorEnvioUserAgent("sem contato"));
 assert.throws(()=>melhorEnvioUserAgent("email@example.test\r\nX: y"));
});
test("Melhor Envio: falha de token preserva status sem expor resposta secreta",async()=>{
 Object.assign(process.env,env);const previous=globalThis.fetch;
 try{globalThis.fetch=async()=>Response.json({error:"invalid_client",secret:"fixture-sensitive"},{status:401});
 await assert.rejects(exchangeAuthorizationCode("melhorenvio","code","verifier"),e=>e instanceof OAuthProviderError&&e.stage==="token"&&e.status===401&&!e.message.includes("fixture-sensitive"));
 }finally{globalThis.fetch=previous;for(const [key,value] of Object.entries(old)){if(value===undefined)delete process.env[key];else process.env[key]=value;}}
});

test("ME perfil: aceita objeto direto ou envelope e rejeita identidade ausente/conflitante",()=>{
 assert.equal(parseMelhorEnvioAccountId({id:123}),"123");assert.equal(parseMelhorEnvioAccountId({data:{id:"account-example"}}),"account-example");
 assert.throws(()=>parseMelhorEnvioAccountId({id:{x:1}}),e=>e.detail==="missing_id");
 assert.throws(()=>parseMelhorEnvioAccountId({id:123,data:{id:456}}),e=>e.detail==="conflicting_id");
});
test("ME perfil: permite somente redirecionamento para o recurso oficial de identidade",async()=>{
 const extra={...env,ME_MODE:"production",ME_PRODUCTION_ENABLED:"true"};
 const saved=Object.fromEntries(Object.keys(extra).map(key=>[key,process.env[key]]));Object.assign(process.env,extra);
 const previous=globalThis.fetch;
 try{
  const calls=[];globalThis.fetch=async(url,init)=>{calls.push(String(url));assert.equal(init.redirect,"manual");assert.equal(init.headers["Content-Type"],"application/json");return calls.length===1?new Response(null,{status:301,headers:{location:"https://www.melhorenvio.com.br/api/v2/me"}}):Response.json({data:{id:123}});};
  assert.equal(await melhorEnvioAccountId("fixture-access"),"123");assert.equal(calls.length,2);
  let n=0;globalThis.fetch=async()=>{n++;return new Response(null,{status:302,headers:{location:"https://untrusted.example/api/v2/me"}});};
  await assert.rejects(melhorEnvioAccountId("fixture-access"),e=>e.detail==="redirect"&&e.status===302);assert.equal(n,1);
  globalThis.fetch=async()=>new Response("<html>not JSON</html>",{status:200});await assert.rejects(melhorEnvioAccountId("fixture-access"),e=>e.detail==="json"&&e.status===200);
  globalThis.fetch=async()=>{throw new TypeError("fetch failed");};await assert.rejects(melhorEnvioAccountId("fixture-access"),e=>e.detail==="network"&&e.status===null);
 }finally{globalThis.fetch=previous;for(const [key,value] of Object.entries(saved)){if(value===undefined)delete process.env[key];else process.env[key]=value;}}
});
