import { allowedOAuthStart, oauthNonceCookie } from "../features/commerce/oauth-hosts";
import {verifyConnection} from "../features/commerce/connection-check.server";
import {providerEnvironment} from "../features/commerce/oauth-providers.server";
import { createFileRoute } from "@tanstack/react-router";
import { adminDb } from "../lib/asaas.server";
import { commerceProviders, randomState, seal, stateDigest } from "../features/commerce/oauth-crypto.server";
import { authorizationUrl, providerConfig } from "../features/commerce/oauth-providers.server";

const reply = (status: number, message: string) =>
  Response.json({ message }, { status, headers: { "Cache-Control": "no-store" } });

export const Route = createFileRoute("/api/integrations/start")({
  server: { handlers: { POST: async ({ request }) => {
    if (process.env.ENABLE_COMMERCE_OAUTH !== "true")
      return reply(503, "Integrações ainda não liberadas.");
    const token = request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];
    if (!token) return reply(401, "Entre para conectar sua conta.");
    const db = adminDb();
    const { data: auth, error: authError } = await db.auth.getUser(token);
    if (authError || !auth.user) return reply(401, "Sessão inválida.");
    const body = await request.json().catch(() => null);
    const provider = body?.provider;
    if (!commerceProviders.includes(provider) || typeof body?.storeId !== "string")
      return reply(400, "Integração inválida.");
    const { data: store, error } = await db.from("stores")
      .select("id").eq("id", body.storeId).eq("owner_id", auth.user.id)
      .eq("sales_mode", "storefront").is("suspended_at", null).maybeSingle();
    if (error || !store) return reply(403, "Loja virtual indisponível nesta conta.");

    if(body.action!==undefined && body.action!=="check")return reply(400,"Operação inválida.");
    try {
      if(body.action==="check"){
        const {data:connection,error:connectionError}=await db.from("commerce_connections").select("provider_user_id,environment").eq("store_id",store.id).eq("provider",provider).maybeSingle();
        if(connectionError||!connection||!connection.provider_user_id)return reply(409,"Conecte sua conta primeiro.");
        if(connection.environment!==providerEnvironment(provider))return reply(409,"Conta em outro ambiente. Reconecte o serviço.");
        const checked=await verifyConnection(store.id,provider,connection.provider_user_id);
        return Response.json({connected:true,...checked},{headers:{"Cache-Control":"no-store"}});
      }
      if(!allowedOAuthStart(new URL(request.url).origin,new URL(providerConfig(provider).redirectUri).origin))return reply(400,"Abra o painel oficial da Katálu para conectar sua conta.");
      const state = randomState();
      const nonce = randomState();
      const verifier = randomState();
      const url = authorizationUrl(provider, state, verifier);
      const { error: saveError } = await db.from("commerce_oauth_attempts").insert({
        state_hash: stateDigest(state),
        nonce_hash: stateDigest(nonce),
        store_id: store.id,
        provider,
        encrypted_verifier: seal(verifier, store.id, provider),
        expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
      });
      if (saveError) throw saveError;
      const cookie=oauthNonceCookie(nonce,600);
      return Response.json({ authorizeUrl: url }, {
        headers: { "Cache-Control": "no-store", "Set-Cookie": cookie },
      });
    } catch {
      return reply(503, body.action==="check"?"Não foi possível confirmar a conexão. Confira a autorização e tente novamente.":"Conexão temporariamente indisponível.");
    }
  } } },
});
