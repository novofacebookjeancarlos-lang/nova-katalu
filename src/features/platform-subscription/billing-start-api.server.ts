import { accountContext } from "./billing-durable-queue.server.ts";
import { startCanonicalBundle } from "./canonical-bundle-provider.server.ts";
import { startContract } from "./start-contract.server.ts";
import { readBoundedJson, RequestBodyTooLarge } from "../../lib/bounded-json.server";
import {publicDb} from "../../lib/supabase";
import { adminDb, asaasEnvironment } from "../../lib/asaas.server";
import type { PixPayment } from "./pix-payment";
import { assertBillingEnvironment, assertCanonicalLifecycle } from "./billing-environment.server";

const respond = (status: number, message: string, pix?: PixPayment) => Response.json({ message, pix }, { status, headers: { "Cache-Control": "no-store" } });

export async function billingStart(request: Request) {
    try {
      const token = request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];
      if (!token) return respond(401, "Entre para continuar.");
      const db = adminDb();
      const environment = asaasEnvironment();
      await assertBillingEnvironment(db,environment);
      const { data: session } = await db.auth.getUser(token);
      if (!session.user) return respond(401, "Entre para continuar.");
      if (!session.user.email || !session.user.email_confirmed_at)
        return respond(403, "Confirme seu endereço de e-mail antes de contratar.");
      const guard=await publicDb(token)?.rpc("control_account_allowed");
      if(guard?.error||guard?.data!==true)return respond(403,"Acesso bloqueado. Fale com o suporte.");
      let body: Record<string,unknown>;
      try {
        const parsed=await readBoundedJson(request);
        if(!parsed||typeof parsed!=="object"||Array.isArray(parsed))return respond(400,"Dados de contratação inválidos.");
        body=parsed as Record<string,unknown>;
      } catch(error){return respond(error instanceof RequestBodyTooLarge?413:400,"Dados de contratação inválidos.");}
      const { slug } = body;
      if (typeof slug !== "string") return respond(400, "Informe seu catálogo.");
      const { data: shop } = await db.from("stores").select("id,onboarding_step,sales_mode,suspended_at")
        .eq("owner_id", session.user.id).eq("slug", slug).maybeSingle();
      if (!shop) return respond(404, "Catálogo não encontrado na sua conta.");
      if (shop.suspended_at) return respond(409,"Loja suspensa.");
      if(["cancelPlan","quoteBundleFinance","payBundle","recoverBundle"].includes(String(body.action)))await assertCanonicalLifecycle(db);
      if(body.action==="cancelPlan"){
        if(typeof body.operationId!=="string"||! /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(body.operationId)
          ||typeof body.reason!=="string"||body.reason.trim().length<8||body.reason.trim().length>240||body.confirmed!==true)
          return respond(400,"Confirme a solicitação de cancelamento.");
        const {data,error}=await db.rpc("commercial_request_cancellation",{p_store:shop.id,p_actor:session.user.id,p_operation:body.operationId,p_reason:body.reason.trim()});
        if(error)return respond(409,"Cancelamento indisponível ou em conciliação.");
        return Response.json({request:data},{status:202,headers:{"Cache-Control":"private, no-store"}});
      }
      if(body.action==="quoteBundleFinance"){
        if(typeof body.quoteId!=="string"||! /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(body.quoteId))return respond(400,"Cotação inválida.");
        const account=await accountContext(db,environment,false);
        const priced=await db.rpc("billing_price_bundle",{p_store:shop.id,p_actor:session.user.id,p_environment:environment,p_account:account,p_quote:body.quoteId});
        if(priced.error)return respond(409,"Cotação indisponível. Atualize as condições comerciais.");
        const terms=priced.data as {operationKind:string;proportionalCents?:number;chargeCents:number;requiresExplicitSchedule?:boolean};
        if(terms.requiresExplicitSchedule===true){
          return Response.json({terms,requiresExplicitSchedule:true},{headers:{"Cache-Control":"no-store"}});
        }
        const details=await db.rpc("commercial_quote_details",{p_store:shop.id,p_actor:session.user.id,p_quote:body.quoteId});
        if(details.error)return respond(409,"Cotação indisponível.");
        return Response.json({terms,quote:details.data},{headers:{"Cache-Control":"no-store"}});
      }
      if(body.action==="payBundle"||body.action==="recoverBundle"){
        const result=await startCanonicalBundle(db,environment,shop.id,{id:session.user.id,email:session.user.email},body);
        return Response.json(result,{headers:{"Cache-Control":"no-store"}});
      }
      if (shop.onboarding_step < 6) return respond(409, "Conclua a pré-configuração antes do pagamento.");
      return await startContract(db,environment,shop,{...session.user,email:session.user.email},body);
    } catch (cause) {
      if (cause instanceof Error && cause.message === "Dados de faturamento recusados pelo Asaas.")
        return respond(422, cause.message);
      return respond(503, "O checkout está indisponível ou em conciliação.");
    }
}
