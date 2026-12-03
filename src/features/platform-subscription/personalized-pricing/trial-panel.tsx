import {useState} from "react";
import {PlanBuilderCard} from "./plan-builder-card";
import {calculatePlan,type PlanSelection} from "./calculate-plan";
import {encodeSelection} from "./selection";
import {formatBillingMoney as money,formatBillingDate as date} from "../plan-account";
import type {PersonalizedAccount} from "./account-contracts";
type Props={account:PersonalizedAccount;initial:PlanSelection;authorized:(url:string,init?:RequestInit)=>Promise<Response>;onReload:()=>void};
export function TrialPanel({account,initial,authorized,onReload}:Props){
  const [selection,setSelection]=useState<PlanSelection|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const trial=account.trial,plan=account.contracts.find(x=>x.kind==="plan");
  const active=trial?.active===true;
  const [editing,setEditing]=useState(!trial);
  if((!trial&&!account.trialAvailable)||(!active&&plan?.active))return null;
  const remaining=trial?Math.max(0,Math.ceil((Date.parse(trial.endsAt)-Date.now())/86400000)):30;
  const quote=selection?calculatePlan(selection):null;
  async function confirm(){
    if(!selection||!quote||busy)return;setBusy(true);setError("");
    try{
      const result=await authorized("/api/billing/start?trial=1",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({action:trial?"upgrade":"start",selection:encodeSelection(selection),priceVersion:quote.priceTableVersion,
          expectedTotalCents:quote.total,confirmed:true})});
      if(!result.ok)throw Error();
      setSelection(null);setEditing(false);onReload();
    }catch{setError("Não foi possível confirmar a cortesia ou o upgrade. Confira a disponibilidade e os limites.");}
    finally{setBusy(false);}
  }
  return <section className="card pb-account" aria-label="Cortesia de lançamento">
    <h3>{active?"Seu período gratuito":trial?.revoked?"Cortesia indisponível":trial?"Cortesia encerrada":"30 dias grátis"}</h3>
    {active?<><p><strong>{remaining} dias restantes</strong> · termina em {date(trial!.firstDueOn)}</p>
      <progress aria-label="Dias gratuitos restantes" value={remaining} max={30}/>
      <p>R$ 0,00 agora · depois {money(plan?.monthlyCents??0)}/mês.</p>
      <a href="/painel">Acessar meu painel</a>
      {!editing&&<button type="button" onClick={()=>setEditing(true)}>Fazer upgrade do plano</button>}</>:
      trial?<p>O prazo gratuito acabou. Confira a primeira mensalidade abaixo para continuar usando seu plano.</p>:
      <p>Escolha o plano. Não será necessário informar dados de pagamento para iniciar a cortesia.</p>}
    {error&&<p role="alert">{error}</p>}
    {editing&&!selection&&(!trial||active)&&<PlanBuilderCard key={encodeSelection(initial)} mode={active?"upgrade":"signup"}
      initialSelection={initial} fixedType={initial.tipo} allowVideo={false} restore={!trial} busy={busy}
      minimumSelection={active?initial:undefined} onConfirm={setSelection}/>}
    {quote&&<div><p>{active?"Novo valor após a cortesia":"Após 30 dias"}: <strong>{money(quote.total)}/mês</strong>. {active?"A data de vencimento não muda.":"Nenhuma cobrança agora."}</p>
      <button type="button" disabled={busy} className="my-plan-primary" onClick={()=>void confirm()}>{busy?"Confirmando…":active?"Confirmar upgrade":"Ativar meus 30 dias grátis"}</button>
      <button type="button" disabled={busy} onClick={()=>setSelection(null)}>Voltar</button></div>}
  </section>;
}
