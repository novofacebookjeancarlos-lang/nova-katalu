import { createFileRoute } from "@tanstack/react-router";
import { adminDb } from "../lib/asaas.server";
import { commerceProviders, randomState, seal, stateDigest } from "../features/commerce/oauth-crypto.server";
import { authorizationUrl } from "../features/commerce/oauth-providers.server";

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

    try {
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
      const cookie = [
        `kat_oauth_nonce=${nonce}`, "HttpOnly", "SameSite=Lax",
        "Path=/api/integrations/callback", "Max-Age=600",
        ...(new URL(request.url).protocol === "https:" ? ["Secure"] : []),
      ].join("; ");
      return Response.json({ authorizeUrl: url }, {
        headers: { "Cache-Control": "no-store", "Set-Cookie": cookie },
      });
    } catch {
      return reply(503, "Conexão temporariamente indisponível.");
    }
  } } },
});
