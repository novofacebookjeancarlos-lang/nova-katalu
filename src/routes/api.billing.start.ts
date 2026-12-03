import {schedulePaidUpgrade,expectedPixCents} from "../features/platform-subscription/personalized-pricing/paid-upgrade.server";
import { confirmTrial } from "../features/platform-subscription/personalized-pricing/unified-plan.server";
import { createFileRoute } from "@tanstack/react-router";
import { adminDb, asaas, asaasEnvironment, type Charge } from "../lib/asaas.server";
import { getOrCreateAsaasCustomer } from "../features/platform-subscription/asaas-customer.server";
import { validBillingIdentity } from "../features/platform-subscription/billing-document";
import { findRenewalInvoice } from "../features/platform-subscription/plan-account";
import { loadPixPayment } from "../features/platform-subscription/pix-payment.server";
import type { PixPayment } from "../features/platform-subscription/pix-payment";
import { amountForSalesMode } from "../features/platform-subscription/pricing.server";
import { assertBillingEnvironment } from "../features/platform-subscription/billing-environment.server";

type RemoteSubscription = { id: string; customer: string; externalReference: string };
const respond = (status: number, message: string, pix?: PixPayment) => Response.json({ message, pix }, { status, headers: { "Cache-Control": "no-store" } });

export const Route = createFileRoute("/api/billing/start")({
  server: { handlers: { POST: async ({ request }) => {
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
      const body = await request.json().catch(() => null);
      const { slug, billingName, cpfCnpj } = body ?? {};
      if (typeof slug !== "string") return respond(400, "Informe seu catálogo.");
      const { data: shop } = await db.from("stores").select("id,onboarding_step,sales_mode,suspended_at")
        .eq("owner_id", session.user.id).eq("slug", slug).maybeSingle();
      if (!shop) return respond(404, "Catálogo não encontrado na sua conta.");
      if (shop.suspended_at) return respond(409,"Loja suspensa.");
      if (shop.onboarding_step < 6) return respond(409, "Conclua a pré-configuração antes do pagamento.");
      if(body.action==="upgradePaid"){
        try{return Response.json(await schedulePaidUpgrade(db,shop.id,session.user.id,body),{headers:{"Cache-Control":"no-store"}});}catch{return respond(409,"Não foi possível confirmar o upgrade. Consulte sua assinatura e tente novamente.");}
      }
      if(body.action==="startTrial"||body.action==="upgradeTrial"||body.action==="selectPlan"){
        try{const trial=await confirmTrial(db,shop.id,session.user.id,body);return trial?Response.json({trial},{headers:{"Cache-Control":"no-store"}}):respond(400,"Seleção ou valor inválido.");}catch{return respond(409,"Cortesia indisponível ou alteração não permitida.");}
      }
      if(typeof billingName!=="string"||typeof cpfCnpj!=="string")return respond(400,"Informe os dados de faturamento.");
      const identity={name:billingName,cpfCnpj,email:session.user.email};
      if(!validBillingIdentity(identity))return respond(400,"Dados de faturamento inválidos.");
      const {data:contract,error:contractError}=await db.from("subscriptions").select("id,monthly_cents,provider_id").eq("store_id",shop.id).eq("kind","plan").maybeSingle();
      if(contractError)throw contractError;
      const {data:terms,error:termsError}=await db.from("personalized_contract_state").select("contract_id").eq("store_id",shop.id).maybeSingle();
      if(termsError)throw termsError;
      let cents: number;
      try {
        if(terms&&contract&&!contract.provider_id){
          const {data,error}=await db.rpc("prepare_personalized_trial_conversion",{shop:shop.id,actor:session.user.id,expected_cents:contract.monthly_cents});
          if(error||data!==contract.id)return respond(409,"A cortesia ainda está vigente ou a assinatura requer conciliação.");
          cents=contract.monthly_cents;
        }else if(contract?.provider_id)cents=contract.monthly_cents;
        else {
          const {data:campaign,error}=await db.from("personalized_trial_campaign").select("enabled,eligible_from").eq("singleton",true).single();
          if(error)throw error;
          if(campaign&&Date.parse(session.user.created_at)>=Date.parse(campaign.eligible_from))return respond(409,"Escolha seu plano personalizado antes de pagar.");
          cents = amountForSalesMode(shop.sales_mode);
        }
      } catch (cause) {
        return respond(409, cause instanceof Error ? cause.message : "Plano indisponível.");
      }
      const { error: upsertError } = await db.rpc("ensure_plan_contract", { shop: shop.id, amount: cents });
      if (upsertError) throw upsertError;
      const { data: local, error: readError } = await db.from("subscriptions").select("*").eq("store_id", shop.id).eq("kind","plan").single();
      if (readError) throw readError;
      if (local.canceled_at) return respond(409, "Assinatura cancelada. A reativação ainda exige operação assistida.");
      if (local.provider_environment !== environment) {
        // Migração de ambiente só para contas sem vínculo financeiro iniciado.
        if (local.provider_id || local.customer_ref || local.paid_until ||
            local.creating_since || local.customer_creating_since || local.status !== "pending")
          return respond(409, "Assinatura de outro ambiente financeiro. Regularize antes de cobrar.");
        const { data: moved, error: switchError } = await db.from("subscriptions")
          .update({ provider_environment: environment })
          .eq("store_id",shop.id).eq("kind","plan").eq("provider_environment",local.provider_environment)
          .is("provider_id",null).is("customer_ref",null).is("paid_until",null)
          .eq("status","pending").select("provider_environment").maybeSingle();
        if (switchError || !moved)
          return respond(409, "Mudança de ambiente financeiro requer conciliação.");
        local.provider_environment = moved.provider_environment;
      }
      if (!local.provider_id && !local.creating_since && local.monthly_cents !== cents) {
        if (local.paid_until || local.status !== "pending")
          return respond(409, "Preço da assinatura divergente. Conciliação necessária antes de cobrar.");
        const { data: updated, error: priceError } = await db.from("subscriptions")
          .update({ monthly_cents: cents }).eq("store_id", shop.id).eq("kind","plan")
          .is("provider_id", null).is("creating_since", null).is("paid_until", null).eq("status", "pending").eq("monthly_cents", local.monthly_cents)
          .select("monthly_cents").maybeSingle();
        if (priceError || !updated)
          return respond(409, "A assinatura mudou durante a contratação. Consulte novamente.");
        local.monthly_cents = updated.monthly_cents;
      }
      const customerId = await getOrCreateAsaasCustomer(db, shop.id, identity);
      if (local.customer_ref && local.customer_ref !== customerId) return respond(409, "Pagador inconsistente; conciliação necessária.");

      let provider = local.provider_id as string | null;
      if (!provider) {
        const reference = `vitrina-${shop.id}`;
        const found = await asaas<{ data: RemoteSubscription[]; hasMore?: boolean }>(`/subscriptions?externalReference=${reference}&customer=${customerId}&limit=100`);
        const matching = found.data.filter(item => item.externalReference === reference && item.customer === customerId);
        if (found.hasMore || matching.length > 1)
          return respond(409, "Busca incompleta ou assinaturas duplicadas no Asaas. Conciliação necessária.");
        provider = matching[0]?.id ?? null;
        if (!provider) {
          // A claimed POST with unknown outcome is recovered by reference on retry.
          const { data: claimed, error } = await db.from("subscriptions").update({ creating_since: new Date().toISOString(), customer_ref: customerId }).eq("store_id", shop.id).eq("kind","plan").is("provider_id", null).is("creating_since", null).eq("monthly_cents", local.monthly_cents).select("store_id").maybeSingle();
          if (error) throw error;
          if (!claimed) return respond(409, "A criação está em conciliação. Tente recuperar a cobrança mais tarde.");
          const created = await asaas<RemoteSubscription>("/subscriptions", {
            method: "POST", body: JSON.stringify({ customer: customerId, externalReference: reference, cycle: "MONTHLY", billingType: "PIX", value: local.monthly_cents / 100, nextDueDate: terms ? local.first_due_on : new Intl.DateTimeFormat("fr-CA", { timeZone: "America/Sao_Paulo", dateStyle: "short" }).format(new Date()) }),
          });
          provider = created.id;
        }
        if (!provider || !/^sub_[a-zA-Z0-9_]+$/.test(provider)) throw new Error("Assinatura inválida.");
        const { error } = await db.from("subscriptions").update({ provider_id: provider, customer_ref: customerId, creating_since: null }).eq("store_id", shop.id).eq("kind","plan").is("provider_id", null);
        if (error) throw error;
      }
      const payments = await asaas<{ data: Charge[] }>(`/subscriptions/${provider}/payments?limit=20`);
      if (payments.data.some(payment => payment.subscription && payment.subscription !== provider))
        throw new Error("Cobrança de outra assinatura.");
      const payment = findRenewalInvoice(payments.data);
      if (!payment) return respond(200, "Assinatura localizada. Consulte a mensalidade para verificar a cobrança.");
      return respond(200, "", await loadPixPayment(payment.id, provider, await expectedPixCents(db,shop.id,local.id,payment.id,payment.dueDate)));
    } catch (cause) {
      if (cause instanceof Error && cause.message === "Dados de faturamento recusados pelo Asaas.")
        return respond(422, cause.message);
      return respond(503, "O checkout está indisponível ou em conciliação.");
    }
  } } },
});
