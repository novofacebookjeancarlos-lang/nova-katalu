import type { SupabaseClient } from "@supabase/supabase-js";
import { asaas, AsaasHttpError, settle, type AsaasEnvironment, type Charge } from "../../lib/asaas.server";
import { sendUpgradeEmails } from "./upgrade-email.server";
import { refreshDomainRoutes } from "../custom-domain/domain-routing.server";
import { reconcileAITopups } from "../merchant-ai/topups.server.ts";
import { billingTrace, observeBillingStep, failureCountOutcome, reportBillingStep, providerFailureOutcome, type BillingTrace } from "./billing-diagnostics.ts";

const PAGE = 200;
const MAX_SUBSCRIPTIONS = 10000;
const MAX_PAYMENTS_PER_SUBSCRIPTION = 10000;

async function reconcileContract(provider: string) {
  let offset=0, more=true, failures=0;
  while(more && offset<MAX_PAYMENTS_PER_SUBSCRIPTION) {
    const observedAt=new Date().toISOString();
    const page=await asaas<{data:Charge[];hasMore:boolean}>(`/subscriptions/${encodeURIComponent(provider)}/payments?limit=100&offset=${offset}`);
    if(!Array.isArray(page.data)||page.data.length>100||typeof page.hasMore!=="boolean"||(page.hasMore&&!page.data.length))
      throw Error("Paginação inconsistente no Asaas.");
    for(const charge of page.data) {
      try {
        if(charge.subscription!==provider) throw Error("Assinatura divergente.");
        await settle(`reconcile:${charge.id}:${charge.deleted===true?"DELETED":charge.status}`,charge,observedAt);
      } catch { failures++; }
    }
    offset+=page.data.length;
    more=page.hasMore;
  }
  return failures+(more?1:0);
}

/** Compatibility only, before durable account binding. Never selected after cutover. */
export async function reconcileLegacyBilling(db: SupabaseClient, environment: AsaasEnvironment, failures: number, maintenance: boolean, trace: BillingTrace = billingTrace("billing")) {
  let checked=0;
    failures+=await observeBillingStep(trace,"legacy_ai_topups",()=>reconcileAITopups(db,environment),failureCountOutcome).catch(()=>1);
    for (let from = 0; from < MAX_SUBSCRIPTIONS; from += PAGE) {
      const { data, error } = await observeBillingStep(trace,"legacy_subscription_page",()=>db.from("subscriptions").select("provider_id")
        .eq("provider_environment",environment).is("cancellation_confirmed_at",null).not("provider_id", "is", null).order("id").range(from, from + PAGE - 1),r=>({result:r.error||!r.data?"failed":"ok",category:r.error||!r.data?"rpc":undefined,httpStatus:r.status}),"rpc");
      if (error || !data) return Response.json({
        checked, failures: failures + 1, error: "Leitura de assinaturas incompleta.",
      }, { status: 503, headers: { "Cache-Control": "no-store" } });
      const pageStart=Date.now();
      let pageFailures=0;
      for (const row of data) {
        checked++;
        const started = Date.now();
        pageFailures += await reconcileContract(row.provider_id).catch(error => {
          if (error instanceof AsaasHttpError)
            reportBillingStep(trace, "legacy_provider_read", started, providerFailureOutcome(error.status));
          return 1;
        });
      }
      failures+=pageFailures;
      reportBillingStep(trace,"legacy_contract_page",pageStart,failureCountOutcome(pageFailures));
      if (data.length < PAGE) {
        // Periodic repair of projections and email must not precede the financial reconciliation.
        const results=maintenance?await Promise.allSettled([
          observeBillingStep(trace,"legacy_domain_routes",()=>refreshDomainRoutes(db),failureCountOutcome),
          observeBillingStep(trace,"legacy_upgrade_emails",()=>sendUpgradeEmails(db,environment),failureCountOutcome),
        ]):[];
        failures+=results.reduce((sum,result)=>sum+(result.status==="fulfilled"?result.value:1),0);
        return Response.json({ checked, failures }, {
          status: failures ? 503 : 200, headers: { "Cache-Control": "no-store" },
        });
      }
    }
    reportBillingStep(trace,"legacy_subscription_limit",Date.now(),{result:"failed",category:"pagination"});
    // Nunca afirmar sucesso enquanto existir a possibilidade de páginas omitidas.
    return Response.json({ checked, failures: failures + 1, error: "Limite operacional atingido." }, {
      status: 503, headers: { "Cache-Control": "no-store" },
    });

}
