import {useState} from "react";
import {PlanBuilderCard} from "./plan-builder-card";
import {calculatePlan,type PlanSelection} from "./calculate-plan";
import {selectionForMode} from "./selection";
import {formatBillingMoney as money,type BillingOverview} from "../plan-account";
export function UnifiedPlanOptions({overview,busy,onConfirm}:{overview:BillingOverview;busy:boolean;onConfirm:(selection:PlanSelection,upgrade:boolean)=>Promise<boolean>}){
 const p=overview.personalized,terms=p?.terms,active=!!p?.trial?.active;
 const [selected,setSelected]=useState<PlanSelection|null>(null),[editing,setEditing]=useState(false);
 const initial:PlanSelection=terms?{tipo:terms.mode==="catalog"?"catalogo":"loja",faixaProdutos:terms.products,faixaFotos:terms.photos}:selectionForMode(overview.store?.mode==="storefront"?"loja":"catalogo");
 if(!overview.store)return null;
 if(!p?.canSelect&&!active)return <section className="my-plan-options"><h2>Upgrade do plano</h2><p>{terms?"Seu plano contratado está preservado.":"Sua mensalidade anterior está preservada."} Alterações de recorrência paga ainda exigem atendimento.</p><PlanBuilderCard mode="signup" initialSelection={initial} restore={false} fixedType={initial.tipo} allowVideo={false}/></section>;
 return <section className="my-plan-options"><h2>{active?"Aumentar meus limites":p?.trialAvailable?"Ative seus 30 dias grátis":"Escolha seu plano"}</h2>
  <p>{active?"Somente upgrade. O vencimento não muda.":p?.trialAvailable?"Sem pagamento inicial. Depois de 30 dias, pague a mensalidade selecionada.":"Confirme os limites e pague pelo Pix."}</p>
  {active&&!editing?<button className="my-plan-primary" onClick={()=>setEditing(true)}>Fazer upgrade</button>:!selected?<PlanBuilderCard mode={active?"upgrade":"signup"} initialSelection={initial} restore={!active} fixedType={initial.tipo} allowVideo={false} minimumSelection={active?initial:undefined} busy={busy} onConfirm={setSelected}/>:<div className="my-plan-activation"><h3>Confirme seu plano</h3><p>{money(calculatePlan(selected).total)} / mês. {active||p?.trialAvailable?"Nenhuma cobrança agora.":"Pagamento na próxima etapa."}</p><button className="my-plan-primary" disabled={busy} onClick={async()=>{if(await onConfirm(selected,active)){setSelected(null);setEditing(false);}}}>{active?"Confirmar upgrade":p?.trialAvailable?"Ativar cortesia":"Confirmar plano"}</button> <button className="my-plan-secondary" disabled={busy} onClick={()=>setSelected(null)}>Voltar</button></div>}
 </section>;
}
