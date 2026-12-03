import { challenge, type CommerceProvider } from "./oauth-crypto.server.ts";

type Configuration = { clientId: string; clientSecret: string; redirectUri: string };
export type ProviderToken = {
  access_token: string; refresh_token: string; expires_in: number;
  user_id?: string | number; scope?: string;
};

function required(value: string | undefined, name: string) {
  if (!value) throw new Error(`Configure ${name} no servidor.`);
  return value;
}

/** The provider requires application name and technical contact; accept the existing email-only configuration. */
export function melhorEnvioUserAgent(value=process.env.ME_USER_AGENT):string {
 const contact=required(value?.trim(),"ME_USER_AGENT");
 if(!/^[\x20-\x7E]+$/.test(contact)||!/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(contact))throw new Error("Contato técnico do Melhor Envio inválido.");
 return /^[^\s()]+@[^\s()]+$/.test(contact)?"Katalu ("+contact+")":contact;
}
export class OAuthProviderError extends Error {
 constructor(readonly stage:"token"|"identity",readonly status:number){super("OAuth "+stage+" HTTP "+status);}
}

export function providerConfig(provider: CommerceProvider): Configuration {
  const prefix = provider === "mercadopago" ? "MP" : "ME";
  const clientId = required(process.env[`${prefix}_CLIENT_ID`], `${prefix}_CLIENT_ID`);
  const clientSecret = required(process.env[`${prefix}_CLIENT_SECRET`], `${prefix}_CLIENT_SECRET`);
  const redirectUri = required(process.env[`${prefix}_REDIRECT_URI`], `${prefix}_REDIRECT_URI`);
  const parsed = new URL(redirectUri);
  if (parsed.protocol !== "https:" || parsed.search || parsed.hash ||
      !parsed.pathname.endsWith("/api/integrations/callback")) {
    throw new Error("Callback OAuth deve ser URL HTTPS estática.");
  }
  return { clientId, clientSecret, redirectUri };
}

export type MerchantEnvironment="sandbox"|"production";
export function providerEnvironment(
  provider: CommerceProvider,env:NodeJS.ProcessEnv=process.env,
):MerchantEnvironment {
  const prefix=provider==="mercadopago"?"MP":"ME";
  const mode=env[prefix+"_MODE"] ?? "sandbox";
  if(mode==="sandbox") return "sandbox";
  if(mode==="production" && env[prefix+"_PRODUCTION_ENABLED"]==="true") return "production";
  throw new Error("Ambiente OAuth não autorizado.");
}

const meScopes = [
  "shipping-calculate", "shipping-generate", "shipping-checkout",
  "shipping-tracking", "shipping-print", "shipping-cancel", "users-read", "orders-read", "cart-read", "cart-write",
].join(" ");

export function authorizationUrl(
  provider: CommerceProvider, state: string, verifier: string,
): string {
  const config = providerConfig(provider);
  const uri = provider === "mercadopago"
    ? new URL("https://auth.mercadopago.com/authorization")
    : new URL(providerEnvironment("melhorenvio")==="production"
      ? "https://melhorenvio.com.br/oauth/authorize"
      : "https://sandbox.melhorenvio.com.br/oauth/authorize");
  uri.searchParams.set("client_id", config.clientId);
  uri.searchParams.set("redirect_uri", config.redirectUri);
  uri.searchParams.set("response_type", "code");
  uri.searchParams.set("state", state);
  if (provider === "mercadopago") {
    uri.searchParams.set("platform_id", "mp");
    uri.searchParams.set("scope", "offline_access");
    uri.searchParams.set("code_challenge", challenge(verifier));
    uri.searchParams.set("code_challenge_method", "S256");
  } else {
    uri.searchParams.set("scope", meScopes);
  }
  return uri.toString();
}

export async function exchangeAuthorizationCode(
  provider: CommerceProvider, code: string, verifier: string,
): Promise<ProviderToken> {
  const config = providerConfig(provider);
  const endpoint = provider === "mercadopago"
    ? "https://api.mercadopago.com/oauth/token"
    : providerEnvironment("melhorenvio")==="production"
      ? "https://melhorenvio.com.br/oauth/token"
      : "https://sandbox.melhorenvio.com.br/oauth/token";
  const payload = {
    grant_type: "authorization_code",
    client_id: config.clientId,
    client_secret: config.clientSecret,
    redirect_uri: config.redirectUri,
    code,
    ...(provider === "mercadopago" ? {
      code_verifier: verifier,
      test_token: providerEnvironment("mercadopago")==="sandbox",
    } : {}),
  };
  const response = await fetch(endpoint, {
    method: "POST",
    signal: AbortSignal.timeout(15_000),
    headers: {
      "Content-Type": "application/json",
      ...(provider === "melhorenvio" ? {
        Accept: "application/json",
        "User-Agent": melhorEnvioUserAgent(),
      } : {}),
    },
    body: JSON.stringify(payload),
  });
  if (!response.ok) throw new OAuthProviderError("token",response.status);
  const data = await response.json() as ProviderToken;
  if (!data.access_token || !data.refresh_token ||
      !Number.isFinite(data.expires_in) || data.expires_in <= 0)
    throw new Error("Resposta de autorização incompleta.");
  return data;
}

/** Renova tokens rotativos. A resposta deve substituir acesso E refresh juntos. */
export async function refreshProviderTokens(
  provider: CommerceProvider, refreshToken: string,
): Promise<ProviderToken> {
  if (!refreshToken || refreshToken.length > 4096) throw new Error("Refresh token inválido.");
  const config = providerConfig(provider);
  const endpoint = provider === "mercadopago"
    ? "https://api.mercadopago.com/oauth/token"
    : providerEnvironment("melhorenvio")==="production"
      ? "https://melhorenvio.com.br/oauth/token"
      : "https://sandbox.melhorenvio.com.br/oauth/token";
  const response = await fetch(endpoint, {
    method: "POST",
    signal: AbortSignal.timeout(15_000),
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      ...(provider === "melhorenvio" ? {
        "User-Agent": melhorEnvioUserAgent(),
      } : {}),
    },
    body: JSON.stringify({
      grant_type: "refresh_token",
      client_id: config.clientId,
      client_secret: config.clientSecret,
      refresh_token: refreshToken,
    }),
  });
  if (!response.ok) throw new Error(`Renovação OAuth indisponível: HTTP ${response.status}`);
  const token = await response.json() as ProviderToken;
  if (typeof token.access_token !== "string" || !token.access_token ||
      typeof token.refresh_token !== "string" || !token.refresh_token ||
      !Number.isSafeInteger(token.expires_in) || token.expires_in <= 0)
    throw new Error("Resposta de renovação OAuth inválida.");
  return token;
}

/** Melhor Envio OAuth may not return a user_id; verify identity with the provider itself. */
export async function verifiedProviderUserId(provider:CommerceProvider,token:ProviderToken):Promise<string>{
 if(provider==="mercadopago"){
  if(token.user_id==null||!/^\d{1,24}$/.test(String(token.user_id)))throw new Error("Conta Mercado Pago não identificada.");
  return String(token.user_id);
 }
 const origin=providerEnvironment(provider)==="production"?"https://melhorenvio.com.br":"https://sandbox.melhorenvio.com.br";
 const response=await fetch(origin+"/api/v2/me",{redirect:"error",signal:AbortSignal.timeout(15000),headers:{
  Authorization:"Bearer "+token.access_token,Accept:"application/json","User-Agent":melhorEnvioUserAgent(),
 }});
 if(!response.ok)throw new OAuthProviderError("identity",response.status);
 const account=await response.json();
 const id=String(account?.id??"");
 if(!/^[a-zA-Z0-9_-]{1,200}$/.test(id))throw new Error("Conta Melhor Envio não identificada.");
 return id;
}
