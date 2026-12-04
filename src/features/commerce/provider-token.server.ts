import { adminDb } from "../../lib/asaas.server.ts";
import { seal, unseal, type CommerceProvider } from "./oauth-crypto.server.ts";
import { refreshProviderTokens, providerEnvironment, validMerchantPublicKey } from "./oauth-providers.server.ts";

/**
 * Server-only credential broker. Never expose an access token to the browser.
 * Callers MUST authorize the requested store before invoking this function.
 */
export async function getMerchantProviderToken(
  storeId: string, provider: CommerceProvider,
): Promise<string> {
  const db = adminDb();
  const { data: current, error } = await db.from("commerce_connections")
    .select("encrypted_access,encrypted_refresh,expires_at,refresh_started_at,environment")
    .eq("store_id", storeId).eq("provider", provider).maybeSingle();
  if (error || !current) throw new Error("Conta do provedor não conectada.");
  if (current.environment !== providerEnvironment(provider))
    throw new Error("Conta conectada em outro ambiente. Reconecte o provedor.");
  const expiresAt = new Date(current.expires_at).getTime();
  if (Number.isNaN(expiresAt)) throw new Error("Expiração OAuth inválida.");
  if (expiresAt > Date.now() + 5 * 60_000)
    return unseal(current.encrypted_access, storeId, provider);

  // Refresh tokens may rotate. An ambiguous timeout cannot be retried safely
  // until the merchant reauthorizes or an operator reconciles with the provider.
  if (current.refresh_started_at)
    throw new Error("Renovação de token pendente de conciliação. Reconecte sua conta.");

  const { data: claimed, error: claimError } = await db.from("commerce_connections")
    .update({ refresh_started_at: new Date().toISOString() })
    .eq("store_id", storeId).eq("provider", provider)
    .eq("encrypted_refresh", current.encrypted_refresh)
    .is("refresh_started_at", null)
    .select("store_id").maybeSingle();
  if (claimError || !claimed)
    throw new Error("Outra renovação está em andamento. Não repetir a solicitação.");

  const refresh = unseal(current.encrypted_refresh, storeId, provider);
  const tokens = await refreshProviderTokens(provider, refresh);
  const { data: updated, error: updateError } = await db.from("commerce_connections")
    .update({
      encrypted_access: seal(tokens.access_token, storeId, provider),
      encrypted_refresh: seal(tokens.refresh_token, storeId, provider),
      expires_at: new Date(Date.now() + tokens.expires_in * 1000).toISOString(),
      refresh_started_at: null,
      ...(provider==="mercadopago"&&validMerchantPublicKey(tokens.public_key)?{provider_public_key:validMerchantPublicKey(tokens.public_key)}:{}),
    }).eq("store_id", storeId).eq("provider", provider)
      .eq("encrypted_refresh", current.encrypted_refresh)
      .not("refresh_started_at", "is", null)
      .select("store_id").maybeSingle();
  if (updateError || !updated)
    throw new Error("Não foi possível salvar a renovação. Reconecte sua conta.");
  return tokens.access_token;
}
