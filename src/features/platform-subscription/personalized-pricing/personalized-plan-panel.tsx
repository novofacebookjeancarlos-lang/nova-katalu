import {useCallback,useEffect,useState,type FormEvent} from "react";
import {TrialPanel} from "./trial-panel";
import {PlanBuilderCard} from "./plan-builder-card";
import {calculatePlan,type PlanSelection} from "./calculate-plan";
import {contractedSelection,type PersonalizedAccount,type ContractKind,type PersonalizedInvoice} from "./account-contracts";
import {encodeSelection,selectionForMode} from "./selection";
import {formatBillingMoney as money,formatBillingDate as date} from "../plan-account";
import {PixCheckout} from "../pix-checkout";
import {usageStatus} from "./change-policy";
import "./personalized-account.css";

type Authorized=(url:string,init?:RequestInit)=>Promise<Response>;
function UsageBar({label,used,limit}:{label:string;used:number;limit:number}){
  return <div className="pb-usage" data-state={usageStatus(used,limit)}><div><strong>{label}</strong><span>{used.toLocaleString("pt-BR")} / {limit.toLocaleString("pt-BR")}</span></div>
    <progress aria-label={label} value={Math.min(used,limit)} max={limit}/>
    {used>=limit?<small>Limite atingido</small>:used*100>=limit*80?<small>Você está perto do limite.</small>:null}</div>;
}
export function PersonalizedPlanPanel({authorized,mode,onReload}:{authorized:Authorized;mode:"catalog"|"storefront";onReload:()=>void}){
  const [account,setAccount]=useState<PersonalizedAccount|null>(null);
  const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false);
  const [message,setMessage]=useState(""),[error,setError]=useState(false);
  const [chosen,setChosen]=useState<PlanSelection|null>(null);
  const [invoices,setInvoices]=useState<PersonalizedInvoice[]>([]);
  const [open,setOpen]=useState<ContractKind|null>(null);
  const reload=useCallback(async()=>{
    try{
      const response=await authorized("/api/billing/account?personalized=1");
      if(!response.ok)throw Error();
      setAccount(await response.json() as PersonalizedAccount);
    }catch{setError(true);setMessage("Não foi possível consultar o plano personalizado.");}
    finally{setLoading(false);}
  },[authorized]);
  useEffect(()=>{void reload();},[reload]);
  const currentPix=invoices.find(x=>x.kind===open)?.pix??null;
  useEffect(()=>{
    if(!currentPix)return;
    let disposed=false,timer:number;
    const poll=async()=>{
      try{
        const res=await authorized("/api/billing/account?personalized=1&payment="+encodeURIComponent(currentPix.id));
        const data=res.ok?await res.json():null;
        if(disposed)return;
        if(["paid","canceled","reversed"].includes(data?.status)){
          setInvoices(old=>old.map(x=>x.pix?.id===currentPix.id?{...x,pix:null}:x));
          setOpen(null);setError(data.status!=="paid");setMessage(data.status==="paid"?"Pagamento confirmado pelo servidor.":"Cobrança cancelada ou estornada.");
          void reload();onReload();return;
        }
      }catch{/* poll recovers temporary errors */}
      if(!disposed)timer=window.setTimeout(poll,5000);
    };
    void poll();return()=>{disposed=true;window.clearTimeout(timer);};
  },[currentPix,authorized,reload,onReload]);
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(!chosen||busy)return;
    const form=new FormData(e.currentTarget),quote=calculatePlan(chosen);
    const converting=!!account?.trial;
    const frozenCents=account?.contracts.find(x=>x.kind==="plan")?.monthlyCents;
    setBusy(true);setMessage("");setError(false);
    try{
      const response=await authorized("/api/billing/start?personalized=1",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({... (converting?{action:"convertTrial",expectedTotalCents:frozenCents}:{selection:encodeSelection(chosen),priceVersion:quote.priceTableVersion,expectedTotalCents:quote.total}),
          billingName:form.get("billingName"),cpfCnpj:form.get("cpfCnpj"),confirmed:form.get("confirmed")==="on"})});
      const data=await response.json();
      if(!response.ok)throw Error();
      const next=data.invoices as PersonalizedInvoice[];
      setInvoices(next);setOpen(next.find(x=>x.pix)?.kind??null);setChosen(null);
      setMessage("Confira as cobranças de teste. A liberação depende da confirmação.");
      await reload();onReload();
    }catch{setError(true);setMessage("Contratação em conciliação. Consulte a assinatura antes de tentar novamente.");await reload();}
    finally{setBusy(false);}
  }
  async function invoice(kind:ContractKind){
    if(busy)return;setBusy(true);setError(false);setMessage("");
    try{
      const response=await authorized("/api/billing/account?personalized=1&invoice="+kind);
      if(!response.ok)throw Error();
      const data=await response.json();
      const monthly=account?.contracts.find(x=>x.kind===kind)?.monthlyCents??0;
      setInvoices(old=>[...old.filter(x=>x.kind!==kind),{kind,monthlyCents:monthly,pix:data.pix??null}]);
      setOpen(data.pix?kind:null);if(!data.pix)setMessage("Nenhuma cobrança em aberto.");
    }catch{setError(true);setMessage("Não foi possível consultar a cobrança.");}
    finally{setBusy(false);}
  }
  if(loading)return <p role="status">Carregando seus limites e contratos…</p>;
  if(!account)return <section className="card"><p role="alert">{message}</p><button type="button" onClick={()=>void reload()}>Tentar novamente</button></section>;
  const plan=account.contracts.find(x=>x.kind==="plan"),video=account.contracts.find(x=>x.kind==="video");
  const active=plan?.active?.kind==="plan"?plan.active:account.trial?.active&&plan?.pending?.kind==="plan"?plan.pending:null,vt=video?.active?.kind==="video"?video.active:null;
  const initial=contractedSelection(account.contracts)??selectionForMode(mode==="catalog"?"catalogo":"loja");
  return <section className="pb-account" aria-label="Plano personalizado">
    <h2>Seu plano personalizado</h2><p>Ambiente de homologação. Nenhuma cobrança real.</p>
    {message&&<p role={error?"alert":"status"}>{message}</p>}
    <TrialPanel account={account} initial={initial} authorized={authorized} onReload={()=>{void reload();onReload();}}/>
    {account.legacyLifetime&&<p>Plano vitalício preservado, sem mensalidade do plano base.</p>}
    {account.contracts.map(contract=><section className="card" key={contract.kind}><h3>{contract.kind==="plan"?"Plano base":"Vídeos curtos"}</h3>
      <p><strong>{money(contract.monthlyCents)} / mês</strong> · {({trial:"Em cortesia",active:"Ativo",pending:"Aguardando pagamento",late:"Em atraso",suspended:"Suspenso",canceled:"Cancelado"} as Record<string,string>)[account.trial?.active&&contract.kind==="plan"?"trial":contract.status]??"Em conciliação"}</p>
      <p>Próxima cobrança: {date(contract.renewalDue)} · Vigência: {date(contract.paidUntil)}</p>
      {contract.graceUntil&&contract.status==="late"&&<p>Regularize até {date(contract.graceUntil)}.</p>}
      {contract.kind==="video"&&contract.active?.kind==="video"&&<p>Hospedagem {money(contract.active.video_hosting_cents)} + visualizações {money(contract.active.video_views_cents)}</p>}
      {contract.hasProvider&&!contract.cancelAtPeriodEnd&&<button type="button" className="my-plan-secondary" disabled={busy} onClick={()=>void invoice(contract.kind)}>Ver cobrança {contract.kind==="video"?"de vídeos":"do plano"}</button>}
    </section>)}
    {active&&<section className="card"><h3>Consumo do seu plano</h3>
      {account.usage.initialized?<><UsageBar label="Produtos" used={account.usage.products} limit={active.max_products}/><UsageBar label="Fotos no produto com mais fotos" used={account.usage.maxPhotosOnProduct} limit={active.max_photos_per_product}/></>:<p>Contadores em conciliação. Nenhum uso estimado será apresentado como real.</p>}
      {vt&&<><UsageBar label="Vídeos" used={account.usage.videos} limit={vt.max_videos}/>{account.usage.views!==null?<UsageBar label="Visualizações estimadas no ciclo" used={account.usage.views} limit={vt.max_views_per_cycle}/>:<p>Franquia de visualizações em conciliação.</p>}</>}
    </section>}
    {account.canStart&&!account.trialAvailable&&!account.trial&&!active&&!chosen&&<PlanBuilderCard key={encodeSelection(initial)} initialSelection={initial} fixedType={mode==="catalog"?"catalogo":"loja"}
      allowVideo={account.videoEnabled} restore={!plan} busy={busy} onConfirm={setChosen}/>}
    {account.trial&&!account.trial.active&&!account.trial.revoked&&!plan?.hasProvider&&!chosen&&account.canStart&&
      <button type="button" className="my-plan-primary" onClick={()=>setChosen(initial)}>Pagar primeira mensalidade</button>}
    {chosen&&<form className="card my-plan-signup-form" onSubmit={submit}><h3>Confirme a contratação</h3>
      <p>Plano {money(account.trial?plan?.monthlyCents??0:calculatePlan(chosen).subtotalPlano)}{chosen.videoHospedagem!==undefined?" + vídeos "+money(calculatePlan(chosen).subtotalVideo):""} / mês.</p>
      <label>Nome de faturamento<input name="billingName" required minLength={3} maxLength={120} autoComplete="off" disabled={busy}/></label>
      <label>CPF/CNPJ fictício<input name="cpfCnpj" required minLength={11} maxLength={20} inputMode="numeric" autoComplete="off" disabled={busy}/></label>
      <label><input type="checkbox" name="confirmed" required disabled={busy}/> Confirmo os valores e a contratação de teste. Não usarei documentos reais.</label>
      <div className="row"><button type="submit" className="my-plan-primary" disabled={busy}>{busy?"Preparando…":"Gerar cobranças de teste"}</button><button type="button" className="my-plan-secondary" disabled={busy} onClick={()=>setChosen(null)}>Voltar</button></div>
    </form>}
    {invoices.filter(x=>x.pix).map(x=><button type="button" key={x.kind} className="my-plan-secondary" onClick={()=>setOpen(x.kind)}>{x.kind==="plan"?"Pix do plano":"Pix dos vídeos"} · {money(x.monthlyCents)}</button>)}
    {currentPix&&open&&<PixCheckout key={currentPix.id+currentPix.expirationDate} payment={currentPix} planName={open==="video"?"Vídeos":"Personalizado"} busy={busy} onRefresh={()=>void invoice(open)} onClose={()=>setOpen(null)}/>}
  </section>;
}
