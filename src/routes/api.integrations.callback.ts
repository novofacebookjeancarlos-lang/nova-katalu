import { timingSafeEqual } from "node:crypto";
import { createFileRoute } from "@tanstack/react-router";
import { adminDb } from "../lib/asaas.server";
import { stateDigest, seal, unseal, type CommerceProvider } from "../features/commerce/oauth-crypto.server";
import { exchangeAuthorizationCode, providerConfig, providerEnvironment, verifiedProviderUserId } from "../features/commerce/oauth-providers.server";

const back = (request: Request, successful = false) => new Response(null, {
  status: 303,
  headers: {
    Location: new URL(successful ? "/painel?secao=loja-integracoes&conexao=ok" : "/painel?secao=loja-integracoes&conexao=erro", request.url).toString(),
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    "Set-Cookie": "kat_oauth_nonce=; Path=/api/integrations/callback; HttpOnly; SameSite=Lax; Max-Age=0",
  },
});

export const Route = createFileRoute("/api/integrations/callback")({
  server: { handlers: { GET: async ({ request }) => {
    if (process.env.ENABLE_COMMERCE_OAUTH !== "true") return back(request);
    const url = new URL(request.url);
    const state = url.searchParams.get("state") ?? "";
    const code = url.searchParams.get("code") ?? "";
    if (!/^[\w-]{30,200}$/.test(state) || !code || code.length > 2048)
      return back(request);
    const nonce = request.headers.get("cookie")?.split(";")
      .map(part => part.trim()).find(part => part.startsWith("kat_oauth_nonce="))
      ?.slice("kat_oauth_nonce=".length) ?? "";
    if (!/^[\w-]{30,200}$/.test(nonce)) return back(request);

    const db = adminDb();
    const { data: attempt, error } = await db.from("commerce_oauth_attempts")
      .select("store_id,provider,nonce_hash,claimed_at,expires_at,encrypted_verifier")
      .eq("state_hash", stateDigest(state)).maybeSingle();
    if (error || !attempt || attempt.claimed_at ||
        new Date(attempt.expires_at).getTime() <= Date.now()) return back(request);
    const digest = Buffer.from(stateDigest(nonce), "hex");
    const stored = Buffer.from(attempt.nonce_hash, "hex");
    if (digest.length !== stored.length || !timingSafeEqual(digest, stored)) return back(request);

    try {
      const provider = attempt.provider as CommerceProvider;
      const config = providerConfig(provider);
      if (new URL(config.redirectUri).origin !== url.origin) return back(request);
      const { data: claimed, error: claimError } = await db.from("commerce_oauth_attempts")
        .update({ claimed_at: new Date().toISOString() })
        .eq("state_hash", stateDigest(state)).is("claimed_at", null)
        .gt("expires_at", new Date().toISOString()).select("state_hash").maybeSingle();
      if (claimError || !claimed) return back(request);
      const verifier = unseal(attempt.encrypted_verifier, attempt.store_id, provider);
      const {data:store,error:storeError}=await db.from("stores").select("id").eq("id",attempt.store_id).eq("sales_mode","storefront").is("suspended_at",null).maybeSingle();
      if(storeError||!store)return back(request);
      const response = await exchangeAuthorizationCode(provider, code, verifier);
      const accountId = await verifiedProviderUserId(provider,response);
      const expiresAt = new Date(Date.now() + response.expires_in * 1000).toISOString();
      const { error: saveError } = await db.from("commerce_connections").upsert({
        store_id: attempt.store_id,
        provider,
        environment:providerEnvironment(provider),
        encrypted_access: seal(response.access_token, attempt.store_id, provider),
        encrypted_refresh: seal(response.refresh_token, attempt.store_id, provider),
        expires_at: expiresAt,
        provider_user_id: accountId,
        connected_at: new Date().toISOString(),
        refresh_started_at: null,
      }, { onConflict: "store_id,provider" });
      if (saveError) throw saveError;
      return back(request, true);
    } catch {
      return back(request);
    }
  } } },
});
