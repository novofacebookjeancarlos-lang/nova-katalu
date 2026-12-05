import {PlanBuilderCard} from "./plan-builder-card";
import {selectionForMode,type PlanSelection} from "./selection";
import type {BillingDetails} from "./trial-confirmation";
import {formatBillingMoney as money,type BillingOverview} from "../plan-account";

/** Read-only compatibility shell while Miguel finishes Turbine. No old
 * calculation, trial admission, upgrade POST or provider subscription writer. */
export type PlanAction="startTrial"|"selectPlan"|"upgradeTrial"|"upgradePaid"|"resumeTrial";
export function UnifiedPlanOptions({overview,busy,
 billingName:_billingName,onConfirm:_onConfirm}:{
 overview:BillingOverview;busy:boolean;billingName:string;
 onConfirm:(selection:PlanSelection,action:PlanAction,details?:BillingDetails)=>Promise<boolean>;
}){
 const p=overview.personalized;
 if(!overview.store)return null;
 const current=overview.subscription;
 const initial=selectionForMode(overview.store.mode==="storefront"?"loja":"catalogo");
 return <section className="my-plan-options">
  <h2>{current?.hasProvider?"Turbine seu plano":"Escolha seu plano"}</h2>
  {current?.hasProvider&&<p>Sua mensalidade consolidada: <strong>{money(current.monthlyCents)}</strong>.
   Cada expansão só será ativada após a confirmação financeira no mesmo contrato.</p>}
  {p?.terms&&<p>Limite informado pela autoridade comercial: {p.terms.products} produtos
   e {p.terms.photos} fotos por produto.</p>}
  <PlanBuilderCard mode={current?.hasProvider?"upgrade":"signup"}
   initialSelection={initial} busy={busy} restore={false}/>
  <p>Para modificar o plano, a cotação e o aceite são realizados pela API comercial autenticada.
   Nenhuma simulação local autoriza cobrança ou modifica direitos.</p>
 </section>;
}
