import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AlertCircle, Check, LockKeyhole, RefreshCw, ShieldCheck } from "lucide-react";
import { ErpWorkspace } from "../erp-export/export-workspace";
import { GoogleFeedWorkspace } from "../google-feed/feed-workspace";
import { BulkWorkspace } from "../bulk-ai/bulk-workspace";
import { DomainSettings } from "../custom-domain/domain-settings";
import { PixCheckout } from "./pix-checkout";
import { formatBillingDate, formatBillingMoney } from "./plan-account";
import type { PixPayment } from "./pix-payment";
import { upgradeState,type UpgradeSummary,type UpgradeInfo } from "./upgrade-catalog";
import { UpgradeMark } from "./upgrade-mark";
import type { UpgradeRequest } from "./upgrade-marketplace";
import "../../styles/merchant-plan.css";
import "../../styles/merchant-pix.css";
export function UpgradeDetail({db,info,summary,sandbox,stale,authorized,reload}:{db:SupabaseClient;info:UpgradeInfo;summary:UpgradeSummary;sandbox:boolean;stale:boolean;authorized:UpgradeRequest;reload:()=>Promise<boolean>}) {
  const kind=info.kind;
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [error,setError]=useState(false);
  const [pix,setPix]=useState<PixPayment|null>(null);
  const [confirmed,setConfirmed]=useState(false);
  const [cancelConfirm,setCancelConfirm]=useState(false);
  useEffect(()=>{
    if(!pix)return;
    let disposed=false;let timer:number;
    const check=async()=>{
      try{
        const response=await authorized(`/api/billing/account?upgrades=1&kind=${kind}&payment=${encodeURIComponent(pix.id)}`);
        const result=response.ok?await response.json():null;
        if(disposed)return;
        if(result?.status==="paid"||result?.status==="reversed"||result?.status==="canceled"){
          setPix(null);setError(result.status!=="paid");
          setMessage(result.status==="paid"?"Pagamento confirmado pelo servidor. Consulte a situação do upgrade.":"A cobrança foi estornada ou cancelada.");
          void reload();return;
        }
      }catch{/* próxima consulta pode recuperar falha temporária */}
      if(!disposed)timer=window.setTimeout(check,5000);
    };
    void check();return()=>{disposed=true;window.clearTimeout(timer);};
  },[authorized,kind,pix,reload]);
  async function action(operation:"contract"|"invoice"|"cancel"){
    if(busy||stale||(operation==="contract"&&(!confirmed||!summary.canContract))||(operation==="invoice"&&!summary.canInvoice)||(operation==="cancel"&&(!summary.canCancel||!cancelConfirm)))return;
    setBusy(true);setError(false);setMessage("");setPix(null);
    try{
      const response=await authorized("/api/billing/account?upgrades=1",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({kind,action:operation,expectedMonthlyCents:summary.monthlyCents,confirmCancellation:cancelConfirm})});
      const data=await response.json() as {pix?:PixPayment|null;message?:string};
      if(!response.ok)throw new Error(data.message||"Operação indisponível.");
      setPix(data.pix??null);
      if(!data.pix)setMessage(operation==="cancel"?"Recorrência encerrada. O período pago permanece disponível.":"Nenhuma mensalidade em aberto. Consulte a situação do upgrade.");
      setCancelConfirm(false);
      setConfirmed(false);
      await reload();
    }catch{setError(true);setMessage("Não foi possível confirmar a operação. Consulte o contrato antes de tentar novamente.");await reload();}
    finally{setBusy(false);}
  }
  const status=upgradeState(summary);
  const manageable=summary.allowed||!!summary.status;
  const [showHistory,setShowHistory]=useState(false);
  return <div className="upgrade-detail">
    <header className="upgrade-detail-heading"><UpgradeMark kind={kind}/><div><p>{info.category} · {info.publisher}</p><h1>{info.title}</h1><span>{info.description}</span></div><span className="kd-status" data-tone={status.tone}>{status.label}</span></header>
    {sandbox&&<p className="my-plan-sandbox"><AlertCircle size={17} aria-hidden="true"/> Ambiente de homologação · Nenhuma cobrança real.</p>}
    {message&&<div className="upgrade-notice" data-error={error} role={error?"alert":"status"}>{message}</div>}
    {(kind==="domain"&&manageable||kind==="erp_export"&&summary.allowed)&&<div className="upgrade-operations">
      {kind==="domain"?<DomainSettings db={db}/>:<ErpWorkspace db={db}/>}
    </div>}
    <div className="upgrade-detail-grid">
      <section className="upgrade-surface upgrade-about"><h2>O que este upgrade oferece</h2><p>{info.detail}</p>
       <ul className="upgrade-features">{info.features.map(feature=><li key={feature}><Check size={18} aria-hidden="true"/>{feature}</li>)}</ul>
       <div className="upgrade-detail-help"><ShieldCheck size={21} aria-hidden="true"/><p>O upgrade tem uma vigência independente. Alterações na recorrência não modificam o seu plano principal.</p></div>
      </section>
      <section className="upgrade-surface upgrade-billing" aria-label="Minha assinatura">
        <div className="upgrade-section-top"><h2>Minha assinatura</h2><button type="button" className="upgrade-icon-button" aria-label="Atualizar situação" disabled={busy||stale} onClick={()=>{setError(false);setMessage("");void reload();}}><RefreshCw size={18} aria-hidden="true"/></button></div>
        <div className="upgrade-price">{summary.monthlyCents===null?<strong className="upgrade-price-unset">Preço a definir</strong>:<><strong>{formatBillingMoney(summary.monthlyCents)}</strong><small>/ mês</small></>}</div>
        <dl className="upgrade-billing-facts"><div><dt>Situação</dt><dd>{status.label}</dd></div>{summary.renewalDue&&<div><dt>Próximo vencimento</dt><dd>{formatBillingDate(summary.renewalDue)}</dd></div>}{summary.paidUntil&&<div><dt>Período pago até</dt><dd>{formatBillingDate(summary.paidUntil)}</dd></div>}{summary.status==="late"&&summary.graceUntil&&<div><dt>Regularize até</dt><dd>{formatBillingDate(summary.graceUntil)}</dd></div>}</dl>
        {summary.cancelAtPeriodEnd&&<p>{summary.cancellationPending?"Cancelamento em conciliação com o Asaas.":"Recorrência encerrada ao fim da vigência paga."}</p>}
        {summary.canContract&&<><label className="upgrade-check"><input type="checkbox" checked={confirmed} disabled={busy||stale} onChange={e=>setConfirmed(e.target.checked)}/><span>Confirmo a contratação mensal por {formatBillingMoney(summary.monthlyCents!)}.</span></label><button type="button" className="upgrade-primary" disabled={busy||stale||!confirmed} onClick={()=>void action("contract")}>{busy?"Processando…":"Ativar upgrade"}</button></>}
        {summary.canInvoice&&<button type="button" className="upgrade-primary" disabled={busy||stale} onClick={()=>void action("invoice")}>Ver cobrança</button>}
        {!summary.canContract&&!summary.canInvoice&&!summary.allowed&&<div className="upgrade-locked"><LockKeyhole size={19} aria-hidden="true"/><div><strong>Contratação ainda indisponível</strong><p>O recurso está em preparação ou homologação. Nenhum pagamento será solicitado agora.</p></div></div>}
        {summary.canCancel&&<details className="upgrade-cancel"><summary>Cancelar recorrência</summary><p>As cobranças abertas serão removidas pelo Asaas. Pagamentos anteriores não serão estornados e a vigência paga permanece.</p><label className="upgrade-check"><input type="checkbox" checked={cancelConfirm} disabled={busy||stale} onChange={e=>setCancelConfirm(e.target.checked)}/><span>Confirmo o encerramento da recorrência.</span></label><button type="button" className="upgrade-secondary" disabled={busy||stale||!cancelConfirm} onClick={()=>void action("cancel")}>Confirmar cancelamento</button></details>}
      </section>
    </div>
    {pix&&<PixCheckout key={pix.id+pix.expirationDate} payment={pix} planName={info.title} busy={busy||stale} onRefresh={()=>void action("invoice")} onClose={()=>setPix(null)}/>}
    <div className="upgrade-operations">
      {(kind==="bulk_ai"||kind==="google_feed")&&!manageable&&<button type="button" className="upgrade-secondary upgrade-history-button" onClick={()=>setShowHistory(v=>!v)} aria-expanded={showHistory}>{showHistory?"Ocultar histórico":"Consultar dados e histórico"}</button>}
      {kind==="bulk_ai"&&(manageable||showHistory)&&<BulkWorkspace db={db}/>}
      {kind==="google_feed"&&(manageable||showHistory)&&<GoogleFeedWorkspace db={db}/>}
    </div>
  </div>;
}
