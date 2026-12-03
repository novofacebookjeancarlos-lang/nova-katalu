import {minimumForUsage} from "./usage";
import {TrialConfirmation,type BillingDetails} from "./trial-confirmation";
import {useState} from "react";
import {PlanBuilderCard} from "./plan-builder-card";
import {calculatePlan,type PlanSelection} from "./calculate-plan";
import {selectionForMode} from "./selection";
import {formatBillingMoney as money,formatBillingDate as date,subscriptionLabel,type BillingOverview} from "../plan-account";
export type PlanAction="startTrial"|"selectPlan"|"upgradeTrial"|"upgradePaid"|"resumeTrial";
export function UnifiedPlanOptions({overview,busy,billingName,onConfirm}:{overview:BillingOverview;busy:boolean;billingName:string;onConfirm:(selection:PlanSelection,action:PlanAction,details?:BillingDetails)=>Promise<boolean>}){
 const p=overview.personalized,terms=p?.terms,active=!!p?.trial?.active,scheduled=p?.scheduled;
 const paid=!active&&overview.subscription?.hasProvider&&subscriptionLabel(overview.subscription)==="Ativo";
 const [selected,setSelected]=useState<PlanSelection|null>(null),[editing,setEditing]=useState(false);
 const initial:PlanSelection=terms?{tipo:terms.mode==="catalog"?"catalogo":"loja",faixaProdutos:terms.products,faixaFotos:terms.photos}:selectionForMode(overview.store?.mode==="storefront"?"loja":"catalogo");
 const minimum=minimumForUsage(initial,p?.usage);
 const action:PlanAction=paid?"upgradePaid":active?"upgradeTrial":p?.trialAvailable?"startTrial":"selectPlan";
 if(!overview.store)return null;
 if(p?.accessState==="support_locked")return <section className="my-plan-activation"><h2>Painel bloqueado</h2><p>Regularize a mensalidade e fale com o suporte para liberar sua conta.</p></section>;
 if(p?.trial&&!p.trial.billingReady&&terms&&p.accessState==="preparing")return <TrialConfirmation cents={terms.monthlyCents} busy={busy} sandbox={overview.sandbox} name={billingName} resuming onSubmit={details=>onConfirm(initial,"resumeTrial",details)}/>;
 if(active&&overview.subscription?.hasProvider)return <section className="my-plan-options"><h2>Seu plano de teste</h2><p>Os limites escolhidos estão ativos. A mensalidade foi programada no Asaas; ampliação de limites com cobrança já emitida exige atendimento até a primeira mensalidade.</p></section>;
 if(scheduled){const retry:PlanSelection={tipo:scheduled.mode==="catalog"?"catalogo":"loja",faixaProdutos:scheduled.products,faixaFotos:scheduled.photos};return <section className="my-plan-activation"><h2>Upgrade {scheduled.status==="synced"?"programado":"em conciliação"}</h2><p>{money(scheduled.monthlyCents)}/mês · {scheduled.products.toLocaleString("pt-BR")} produtos · {scheduled.photos} fotos por produto.</p><p>Vencimento: {date(scheduled.effectiveOn)}. Os novos limites serão liberados após a confirmação do Pix.</p>{scheduled.status==="reserved"&&<button className="my-plan-primary" disabled={busy} onClick={()=>void onConfirm(retry,"upgradePaid")}>Conferir upgrade</button>}</section>;}
 if(!p?.canSelect&&!active&&!paid)return <section className="my-plan-options"><h2>Seu plano</h2><p>Regularize a assinatura para ampliar os limites.</p></section>;
 const upgrading=active||paid;
 if(!minimum&&upgrading)return <section className="my-plan-options"><h2>Upgrade do plano</h2><p role="alert">Seu catálogo já possui {p?.usage?.products??0} produtos e até {p?.usage?.photos??0} fotos em um produto, incluindo variações. Esse uso excede os limites dos planos disponíveis. Seu plano atual foi preservado. Para mudar de plano, ajuste as fotos e produtos ou fale com o suporte.</p><a href="/painel?secao=produtos">Conferir produtos cadastrados</a></section>;
 return <section className="my-plan-options"><h2>{upgrading?"Upgrade do plano":p?.trialAvailable?"Ative seus 30 dias grátis":"Escolha seu plano"}</h2>
  <p>{paid?"O novo valor será aplicado à próxima mensalidade ainda não gerada. A ampliação será liberada após pagamento.":active?"Somente upgrade. O vencimento não muda.":p?.trialAvailable?"Sem pagamento inicial. Depois de 30 dias, pague a mensalidade selecionada.":"Confirme os limites e pague pelo Pix."}</p>
  {upgrading&&!editing?<button className="my-plan-primary" onClick={()=>setEditing(true)}>Fazer upgrade</button>:!selected?<PlanBuilderCard mode={upgrading?"upgrade":"signup"} initialSelection={minimum??initial} restore={!upgrading} fixedType={active||(paid&&initial.tipo==="loja")?initial.tipo:undefined} allowVideo={false} minimumSelection={upgrading?minimum??initial:undefined} busy={busy} onConfirm={setSelected}/>:action==="startTrial"?<TrialConfirmation cents={calculatePlan(selected).total} busy={busy} sandbox={overview.sandbox} name={billingName} resuming={false} onBack={()=>setSelected(null)} onSubmit={details=>onConfirm(selected,action,details)}/>:<div className="my-plan-activation"><h3>Confirme seu plano</h3><p>{money(calculatePlan(selected).total)} / mês. {paid?"Mudança na próxima mensalidade, sem cobrança adicional agora.":active||p?.trialAvailable?"Nenhuma cobrança agora.":"Pagamento na próxima etapa."}</p><button className="my-plan-primary" disabled={busy} onClick={async()=>{if(await onConfirm(selected,action)){setSelected(null);setEditing(false);}}}>{upgrading?"Confirmar upgrade":p?.trialAvailable?"Ativar cortesia":"Confirmar plano"}</button> <button className="my-plan-secondary" disabled={busy} onClick={()=>setSelected(null)}>Voltar</button></div>}
 </section>;
}
