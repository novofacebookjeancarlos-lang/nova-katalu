import { challenge, type CommerceProvider } from "./oauth-crypto.server.ts";

type Configuration = { clientId: string; clientSecret: string; redirectUri: string };
export type ProviderToken = {
  access_token: string; refresh_token: string; expires_in: number;
  user_id?: string | number; scope?: string; public_key?: string;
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
 readonly stage:"token"|"identity";
 readonly status:number|null;
 readonly detail:"http"|"network"|"redirect"|"json"|"missing_id"|"conflicting_id";
 constructor(stage:OAuthProviderError["stage"],status:number|null,detail:OAuthProviderError["detail"]="http"){
  super("OAuth "+stage+" "+detail+(status===null?"":" HTTP "+status));
  this.stage=stage;this.status=status;this.detail=detail;
 }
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
    // Restore the authorization parameters used by the previously successful connection.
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
 return melhorEnvioAccountId(token.access_token);
}

/** Only the provider's authenticated current-user resource establishes identity. */
export async function melhorEnvioAccountId(accessToken:string):Promise<string>{
 const live=providerEnvironment("melhorenvio")==="production";
 const origin=live?"https://melhorenvio.com.br":"https://sandbox.melhorenvio.com.br";
 const allowed=new Set(live?[origin,"https://www.melhorenvio.com.br"]:[origin]);
 const headers={Authorization:"Bearer "+accessToken,Accept:"application/json","Content-Type":"application/json","User-Agent":melhorEnvioUserAgent()};
 const signal=AbortSignal.timeout(15000);
 let url=new URL(origin+"/api/v2/me");
 for(let hop=0;hop<3;hop++){
  let response:Response;
  try{response=await fetch(url.toString(),{method:"GET",redirect:"manual",signal,headers});}
  catch{throw new OAuthProviderError("identity",null,"network");}
  if([301,302,303,307,308].includes(response.status)){
   const location=response.headers.get("location");
   let destination:URL;
   try{if(!location)throw new Error();destination=new URL(location,url);}
   catch{throw new OAuthProviderError("identity",response.status,"redirect");}
   if(!allowed.has(destination.origin)||destination.username||destination.password||destination.search||destination.hash||!/^\/api\/v2\/me\/?$/.test(destination.pathname))throw new OAuthProviderError("identity",response.status,"redirect");
   url=destination;continue;
  }
  if(!response.ok)throw new OAuthProviderError("identity",response.status);
  let profile:unknown;
  try{profile=await response.json();}catch{throw new OAuthProviderError("identity",response.status,"json");}
  return parseMelhorEnvioAccountId(profile,response.status);
 }
 throw new OAuthProviderError("identity",null,"redirect");
}
function profileObject(value:unknown):Record<string,unknown>{
 return value!==null&&typeof value==="object"&&!Array.isArray(value)?value as Record<string,unknown>:{};
}
export function parseMelhorEnvioAccountId(value:unknown,status=200):string{
 const root=profileObject(value);
 const canonical=(raw:unknown)=>typeof raw==="number"&&Number.isSafeInteger(raw)&&raw>0?String(raw):typeof raw==="string"&&/^[a-zA-Z0-9_-]{1,200}$/.test(raw)&&raw!=="0"?raw:undefined;
 const direct=canonical(root.id),nested=canonical(profileObject(root.data).id);
 if(direct&&nested&&direct!==nested)throw new OAuthProviderError("identity",status,"conflicting_id");
 const id=direct??nested;
 if(!id)throw new OAuthProviderError("identity",status,"missing_id");
 return id;
}

export function validMerchantPublicKey(value:unknown):string|null {
  return typeof value==="string"&&/^(APP_USR|TEST)-[A-Za-z0-9-]{10,150}$/.test(value)?value:null;
}
