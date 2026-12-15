import { adminDb } from "../../lib/asaas.server";
import { checkoutDiagnostic } from "./availability.server";
import { verifyConnection } from "../commerce/connection-check.server";
import { mpMode } from "./mercadopago.server";
import { providerEnvironment } from "../commerce/oauth-providers.server";
import { requirePublicRateLimit,PublicRateLimitExceeded } from "./rate.server";
import {verifiedTokenSessionId} from "./session-identity.server";

const reply=(status:number,message:string)=>Response.json({message},{
  status,headers:{"Cache-Control":"private, no-store"},
});
type ProviderState="not_connected"|"environment_mismatch"|"connected_unverified"|
  "not_required"|"operational"|"authorization_expired"|"temporarily_unavailable";
type ProviderResult={provider:"mercadopago"|"melhorenvio";state:ProviderState;message:string};

/**
 * Store-owner-only on-demand provider check. Not used by public storefront
 * rendering, so no provider HTTP request is made on every product page.
 */

/** Owner-only on-demand provider readiness, never called on public storefront views. */
export async function handleStorefrontReadiness(request:Request):Promise<Response> {
    const authorization=request.headers.get("authorization");
    const token=authorization?.match(/^Bearer (\S+)$/)?.[1];
    if(!token)return reply(401,"Entre na sua conta para conferir o checkout.");
    const storeId=new URL(request.url).searchParams.get("storeId")??"";
    if(!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(storeId))
      return reply(400,"Loja inválida.");
    try{
      const db=adminDb();
      const {data:auth,error:authError}=await db.auth.getUser(token);
      if(authError||!auth.user)return reply(401,"Sessão inválida.");
      const sessionId=verifiedTokenSessionId(token,auth.user.id);
      if(!sessionId)return reply(401,"Sessão inválida ou encerrada.");
      const {data:store,error}=await db.from("stores")
        .select("id,published,sales_mode,suspended_at,checkout_delivery_mode")
        .eq("id",storeId).eq("owner_id",auth.user.id).maybeSingle();
      if(error||!store)return reply(403,"Esta loja não pertence à sua conta.");
      const {data:sessionAllowed,error:sessionError}=await db.rpc("storefront_verify_owner_session",{
        p_store:storeId,p_user:auth.user.id,p_session:sessionId,
      });
      if(sessionError)return reply(503,"Não foi possível confirmar sua sessão.");
      if(sessionAllowed!==true)return reply(403,"Conta ou loja suspensa, sessão encerrada ou acesso revogado.");
      try{await requirePublicRateLimit(db,request,"owner-readiness:"+store.id,"quote");}
      catch(error){
        return reply(error instanceof PublicRateLimitExceeded?429:503,
          error instanceof PublicRateLimitExceeded?"Muitas verificações. Tente mais tarde.":"Proteção de verificação indisponível.");
      }
      const diagnostic=await checkoutDiagnostic(db,store);
      const {data:connections,error:connectionsError}=await db.from("commerce_connections")
        .select("provider,provider_user_id,environment,expires_at,refresh_started_at")
        .eq("store_id",storeId);
      if(connectionsError)return reply(503,"Não foi possível consultar as conexões da loja.");
      const providers=await Promise.all((["mercadopago","melhorenvio"] as const).map(
        async(provider):Promise<ProviderResult>=>{
          if(provider==="melhorenvio"&&store.checkout_delivery_mode==="payment_only")
            return {provider,state:"not_required",message:"Opcional no modo Só pagamento."};
          const connected=connections?.find(c=>c.provider===provider);
          if(!connected?.provider_user_id)return {provider,state:"not_connected",message:"Conecte a conta."};
          let expected:string;
          try{expected=provider==="mercadopago"?mpMode():providerEnvironment(provider);}
          catch{return {provider,state:"environment_mismatch",message:"Configure o ambiente da integração."};}
          if(connected.environment!==expected)
            return {provider,state:"environment_mismatch",message:"Conta vinculada ao ambiente errado. Reconecte."};
          if(connected.refresh_started_at)
            return {provider,state:"authorization_expired",message:"Renovação pendente. Reconecte sua conta."};
          try {
            await verifyConnection(storeId,provider,connected.provider_user_id);
            return {provider,state:"operational",message:"Conta verificada no provedor. Nenhuma cobrança ou compra de frete foi realizada."};
          }catch(error){
            const reason=error instanceof Error?error.message.toLowerCase():"";
            const expired=/token|autoriz|renova|reconect|credencial|401|403/.test(reason);
            return {provider,state:expired?"authorization_expired":"temporarily_unavailable",
              message:expired?"Autorização vencida ou revogada. Reconecte sua conta.":
                "Não foi possível confirmar o serviço no momento. Tente novamente."};
          }
        }));
      const mp=providers[0],me=providers[1];
      const blockers=[...diagnostic.blockers];
      if(mp.state!=="operational"&&diagnostic.enabled)
        blockers.push("Mercado Pago precisa de autorização válida: "+mp.message);
      if(diagnostic.shipping&&me.state!=="operational")
        blockers.push("Melhor Envio não confirmado: "+me.message);
      return Response.json({
        ...diagnostic,providerChecks:providers,blockers,
        readyToSell:diagnostic.enabled&&diagnostic.deliveryReady&&
          mp.state==="operational"&&(!diagnostic.shipping||me.state==="operational"),
      },{headers:{"Cache-Control":"private, no-store"}});
    }catch{return reply(503,"Não foi possível conferir a disponibilidade. Tente novamente.");}
}
