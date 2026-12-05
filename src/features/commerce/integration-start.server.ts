import {publicDb} from "../../lib/supabase";
import {verifyMerchantIdentity,verifyMerchantOwner} from "../security-foundation/merchant-owner-session.server";
import {integrationInput} from "./integration-input.server";
import {sealOAuthAttempt} from "./oauth-attempt.server";
import { allowedOAuthStart, oauthNonceCookie } from "./oauth-hosts";
import {verifyConnection} from "./connection-check.server";
import {providerEnvironment} from "./oauth-providers.server";
import { adminDb } from "../../lib/admin-db.server";
import { randomState, stateDigest } from "./oauth-crypto.server";
import { authorizationUrl, providerConfig } from "./oauth-providers.server";
import {checkCommercialOperation} from "./operational-authority.server.ts";

const reply = (status: number, message: string) =>
  Response.json({ message }, { status, headers: { "Cache-Control": "no-store" } });

export async function integrationStart(request:Request){
    if (process.env.ENABLE_COMMERCE_OAUTH !== "true")
      return reply(503, "Integrações ainda não liberadas.");
    const token = request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];
    if (!token) return reply(401, "Entre para conectar sua conta.");
    const db = adminDb();
    const body = await integrationInput(request);
    if(!body)return reply(400,"Integração inválida.");
    const {provider}=body;
    const identity=await verifyMerchantIdentity(db,token);
    if(!identity)return reply(401,"Sessão inválida.");
    if(!await verifyMerchantOwner(db,publicDb(token),body.storeId,identity))return reply(403,"Loja ou sessão indisponível.");
    const { data: store, error } = await db.from("stores")
      .select("id").eq("id", body.storeId).eq("owner_id", identity.actor)
      .eq("sales_mode", "storefront").is("suspended_at", null).maybeSingle();
    if (error || !store) return reply(403, "Loja virtual indisponível nesta conta.");

    try {
      if(body.action==="check"){
        const {data:connection,error:connectionError}=await db.from("commerce_connections").select("provider_user_id,environment").eq("store_id",store.id).eq("provider",provider).maybeSingle();
        if(connectionError||!connection||!connection.provider_user_id)return reply(409,"Conecte sua conta primeiro.");
        if(connection.environment!==providerEnvironment(provider))return reply(409,"Conta em outro ambiente. Reconecte o serviço.");
        const checked=await verifyConnection(store.id,provider,connection.provider_user_id);
        return Response.json({connected:true,...checked},{headers:{"Cache-Control":"no-store"}});
      }
      const commercial=await checkCommercialOperation(db,store.id,provider==="mercadopago"?"integration.mercadopago":"integration.melhorenvio");
      if(commercial)return commercial;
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
        encrypted_verifier: sealOAuthAttempt(verifier,identity,store.id,provider),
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
}
