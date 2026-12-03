import {useState} from "react";
import {PlanBuilderCard} from "./plan-builder-card";
import {calculatePlan,type PlanSelection} from "./calculate-plan";
import {selectionForMode} from "./selection";
import {formatBillingMoney as money,formatBillingDate as date,subscriptionLabel,type BillingOverview} from "../plan-account";
export type PlanAction="startTrial"|"selectPlan"|"upgradeTrial"|"upgradePaid";
export function UnifiedPlanOptions({overview,busy,onConfirm}:{overview:BillingOverview;busy:boolean;onConfirm:(selection:PlanSelection,action:PlanAction)=>Promise<boolean>}){
 const p=overview.personalized,terms=p?.terms,active=!!p?.trial?.active,scheduled=p?.scheduled;
 const paid=!active&&overview.subscription?.hasProvider&&subscriptionLabel(overview.subscription)==="Ativo";
 const [selected,setSelected]=useState<PlanSelection|null>(null),[editing,setEditing]=useState(false);
 const initial:PlanSelection=terms?{tipo:terms.mode==="catalog"?"catalogo":"loja",faixaProdutos:terms.products,faixaFotos:terms.photos}:selectionForMode(overview.store?.mode==="storefront"?"loja":"catalogo");
 const action:PlanAction=paid?"upgradePaid":active?"upgradeTrial":p?.trialAvailable?"startTrial":"selectPlan";
 if(!overview.store)return null;
 if(scheduled){const retry:PlanSelection={tipo:scheduled.mode==="catalog"?"catalogo":"loja",faixaProdutos:scheduled.products,faixaFotos:scheduled.photos};return <section className="my-plan-activation"><h2>Upgrade {scheduled.status==="synced"?"programado":"em conciliação"}</h2><p>{money(scheduled.monthlyCents)}/mês · {scheduled.products.toLocaleString("pt-BR")} produtos · {scheduled.photos} fotos por produto.</p><p>Vencimento: {date(scheduled.effectiveOn)}. Os novos limites serão liberados após a confirmação do Pix.</p>{scheduled.status==="reserved"&&<button className="my-plan-primary" disabled={busy} onClick={()=>void onConfirm(retry,"upgradePaid")}>Conferir upgrade</button>}</section>;}
 if(!p?.canSelect&&!active&&!paid)return <section className="my-plan-options"><h2>Seu plano</h2><p>Regularize a assinatura para ampliar os limites.</p></section>;
 const upgrading=active||paid;
 return <section className="my-plan-options"><h2>{upgrading?"Upgrade do plano":p?.trialAvailable?"Ative seus 30 dias grátis":"Escolha seu plano"}</h2>
  <p>{paid?"O novo valor será aplicado à próxima mensalidade ainda não gerada. A ampliação será liberada após pagamento.":active?"Somente upgrade. O vencimento não muda.":p?.trialAvailable?"Sem pagamento inicial. Depois de 30 dias, pague a mensalidade selecionada.":"Confirme os limites e pague pelo Pix."}</p>
  {upgrading&&!editing?<button className="my-plan-primary" onClick={()=>setEditing(true)}>Fazer upgrade</button>:!selected?<PlanBuilderCard mode={upgrading?"upgrade":"signup"} initialSelection={initial} restore={!upgrading} fixedType={active||!upgrading||initial.tipo==="loja"?initial.tipo:undefined} allowVideo={false} minimumSelection={upgrading?initial:undefined} busy={busy} onConfirm={setSelected}/>:<div className="my-plan-activation"><h3>Confirme seu plano</h3><p>{money(calculatePlan(selected).total)} / mês. {paid?"Mudança na próxima mensalidade, sem cobrança adicional agora.":active||p?.trialAvailable?"Nenhuma cobrança agora.":"Pagamento na próxima etapa."}</p><button className="my-plan-primary" disabled={busy} onClick={async()=>{if(await onConfirm(selected,action)){setSelected(null);setEditing(false);}}}>{upgrading?"Confirmar upgrade":p?.trialAvailable?"Ativar cortesia":"Confirmar plano"}</button> <button className="my-plan-secondary" disabled={busy} onClick={()=>setSelected(null)}>Voltar</button></div>}
 </section>;
}
