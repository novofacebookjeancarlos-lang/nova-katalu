import { adminDb } from "../../lib/asaas.server.ts";
import { seal, unseal, type CommerceProvider, type CredentialProvider } from "./oauth-crypto.server.ts";
import { refreshProviderTokens, providerEnvironment, validMerchantPublicKey, type ProviderToken } from "./oauth-providers.server.ts";
import type { SupabaseClient } from "@supabase/supabase-js";

type TokenScope = Readonly<{storeId:string; provider:CredentialProvider; environment:string; accountId?:string}>;
type Refresh = (refresh:string)=>Promise<ProviderToken>;

/** One broker for existing OAuth providers and marketplace adapters. New
 * adapters supply only the verified protocol refresh callback. All callers
 * must authorize the store before using this server-only credential broker. */
export async function getScopedProviderToken(db:SupabaseClient,scope:TokenScope,refreshTokens:Refresh):Promise<string>{
  const {storeId,provider,environment,accountId}=scope;
  const {data:current,error}=await db.from("commerce_connections")
    .select("encrypted_access,encrypted_refresh,expires_at,refresh_started_at,environment,provider_user_id,connected_at")
    .eq("store_id",storeId).eq("provider",provider).maybeSingle();
  if(error||!current)throw Error("Conta do provedor não conectada.");
  if(current.environment!==environment||(accountId!==undefined&&current.provider_user_id!==accountId))
    throw Error("Conta ou ambiente diferente da conexão autorizada. Reconecte o provedor.");
  const expiresAt=Date.parse(current.expires_at);
  if(!Number.isFinite(expiresAt))throw Error("Expiração OAuth inválida.");
  if(current.refresh_started_at)throw Error("Renovação de token pendente de conciliação. Reconecte sua conta.");
  if(expiresAt>Date.now()+5*60_000)return unseal(current.encrypted_access,storeId,provider);

  const stamp=new Date().toISOString();
  const binding=()=>db.from("commerce_connections");
  // Include the original connection epoch and environment in both CAS writes.
  const {data:claimed,error:claimError}=await binding().update({refresh_started_at:stamp})
    .eq("store_id",storeId).eq("provider",provider).eq("environment",environment)
    .eq("connected_at",current.connected_at).eq("encrypted_refresh",current.encrypted_refresh)
    .is("refresh_started_at",null).select("store_id").maybeSingle();
  if(claimError||!claimed)throw Error("Outra renovação está em andamento. Não repetir a solicitação.");
  const tokens=await refreshTokens(unseal(current.encrypted_refresh,storeId,provider));
  if(typeof tokens.access_token!=="string"||!tokens.access_token||
     typeof tokens.refresh_token!=="string"||!tokens.refresh_token||
     !Number.isSafeInteger(tokens.expires_in)||tokens.expires_in<=0||tokens.expires_in>315360000)
    throw Error("Resposta de renovação OAuth inválida.");
  if(accountId!==undefined&&tokens.user_id!=null&&String(tokens.user_id)!==accountId)
    throw Error("Renovação de outra conta. Reconecte sua conta.");
  const {data:updated,error:updateError}=await binding().update({
    encrypted_access:seal(tokens.access_token,storeId,provider),
    encrypted_refresh:seal(tokens.refresh_token,storeId,provider),
    expires_at:new Date(Date.now()+tokens.expires_in*1000).toISOString(),refresh_started_at:null,
    ...(provider==="mercadopago"&&validMerchantPublicKey(tokens.public_key)?{provider_public_key:validMerchantPublicKey(tokens.public_key)}:{}),
  }).eq("store_id",storeId).eq("provider",provider).eq("environment",environment)
    .eq("connected_at",current.connected_at).eq("encrypted_refresh",current.encrypted_refresh)
    .eq("refresh_started_at",stamp).select("store_id").maybeSingle();
  if(updateError||!updated)throw Error("Não foi possível salvar a renovação. Reconecte sua conta.");
  return tokens.access_token;
}

export async function getMerchantProviderToken(storeId:string,provider:CommerceProvider):Promise<string>{
  return getScopedProviderToken(adminDb(),{storeId,provider,environment:providerEnvironment(provider)},
    refresh=>refreshProviderTokens(provider,refresh));
}
