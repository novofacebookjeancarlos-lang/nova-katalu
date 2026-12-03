import { useCallback, useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AlertCircle, CalendarDays, LockKeyhole } from "lucide-react";
import { LoadingState } from "../../ui/vitrina/dashboard";
import { GoogleFeedWorkspace } from "../google-feed/feed-workspace";
import { BulkWorkspace } from "../bulk-ai/bulk-workspace";
import { DomainSettings } from "../custom-domain/domain-settings";
import { PixCheckout } from "./pix-checkout";
import { formatBillingDate, formatBillingMoney } from "./plan-account";
import type { PixPayment } from "./pix-payment";
import type { UpgradeKind } from "./upgrade-policy";
import "../../styles/merchant-plan.css";
import "../../styles/merchant-pix.css";

const sectionKinds: Record<string, UpgradeKind> = {
  dominio:"domain","ia-lote":"bulk_ai","google-shopping":"google_feed","erp-contador":"erp_export",
};
export const sectionUpgrade = (section: string): UpgradeKind | null => sectionKinds[section] ?? null;
const details: Record<UpgradeKind, { title:string; description:string }> = {
  domain:{title:"Domínio próprio",description:"Use seu endereço personalizado na vitrine da sua loja."},
  bulk_ai:{title:"IA em lote",description:"Prepare fotos e descrições de produtos em conjunto, com revisão antes de aplicar."},
  google_feed:{title:"Google Shopping",description:"Disponibilize seu catálogo de produtos para o Google Merchant Center."},
  erp_export:{title:"ERP e Contador",description:"Organize exportações de produtos, pedidos e informações financeiras."},
};
type Summary = {
  kind:UpgradeKind;name:string;monthlyCents:number|null;status:string|null;allowed:boolean;
  paidUntil:string|null;renewalDue:string|null;graceUntil:string|null;cancelAtPeriodEnd:boolean;
  canContract:boolean;canInvoice:boolean;canCancel:boolean;cancellationPending:boolean;
};
const states: Record<string,string> = {pending:"Aguardando pagamento",active:"Ativo",late:"Em atraso",suspended:"Suspenso",canceled:"Cancelado"};

export function UpgradeScreen({db,kind}:{db:SupabaseClient;kind:UpgradeKind}) {
  const [summary,setSummary]=useState<Summary|null>(null);
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [error,setError]=useState(false);
  const [sandbox,setSandbox]=useState(false);
  const [pix,setPix]=useState<PixPayment|null>(null);
  const [confirmed,setConfirmed]=useState(false);
  const [cancelConfirm,setCancelConfirm]=useState(false);
  const authorized=useCallback(async (url:string,init?:RequestInit)=>{
    const {data}=await db.auth.getSession();
    if(!data.session) throw new Error("Sessão expirada.");
    return fetch(url,{...init,headers:{Authorization:`Bearer ${data.session.access_token}`,...(init?.headers??{})}});
  },[db]);
  const reload=useCallback(async()=>{
    try{
      const response=await authorized("/api/billing/account?upgrades=1");
      if(!response.ok) throw new Error("Consulta indisponível.");
      const payload=await response.json() as {upgrades:Summary[];sandbox:boolean};
      const item=payload.upgrades.find(upgrade=>upgrade.kind===kind);
      if(!item) throw new Error("Upgrade não localizado.");
      setSummary(item);setSandbox(payload.sandbox);
      return true;
    }catch{
      setSummary(null);setError(true);setMessage("Não foi possível carregar o upgrade. Tente novamente.");
      return false;
    }finally{setLoading(false);}
  },[authorized,kind]);
  useEffect(()=>{void reload();},[reload]);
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
    if(busy||!summary||(operation==="contract"&&(!confirmed||!summary.canContract))||(operation==="invoice"&&!summary.canInvoice)||(operation==="cancel"&&(!summary.canCancel||!cancelConfirm)))return;
    setBusy(true);setError(false);setMessage("");setPix(null);
    try{
      const response=await authorized("/api/billing/account?upgrades=1",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({kind,action:operation,expectedMonthlyCents:summary.monthlyCents,confirmCancellation:cancelConfirm})});
      const data=await response.json() as {pix?:PixPayment|null;message?:string};
      if(!response.ok)throw new Error("Operação indisponível.");
      setPix(data.pix??null);
      if(!data.pix)setMessage(operation==="cancel"?"Recorrência encerrada. O período pago permanece disponível.":"Nenhuma mensalidade em aberto. Consulte a situação do upgrade.");
      setCancelConfirm(false);
      setConfirmed(false);
      await reload();
    }catch{setError(true);setMessage("Não foi possível confirmar a operação. Consulte o contrato antes de tentar novamente.");await reload();}
    finally{setBusy(false);}
  }
  const info=details[kind];
  return <div className="my-plan-page">
    <header><h1>{info.title}</h1><p>{info.description}</p></header>
    {sandbox&&<p className="my-plan-sandbox"><AlertCircle size={17} aria-hidden="true"/>Ambiente de homologação · Nenhuma cobrança real.</p>}
    {message&&<p role={error?"alert":"status"}>{message}</p>}
    {loading?<LoadingState label="Carregando upgrade"/>:!summary?<section className="card">
      <button type="button" className="kat-outline" onClick={()=>{setLoading(true);setError(false);setMessage("");void reload();}}>Tentar novamente</button>
    </section>:<>
      <section className="card">
        <h2>Minha assinatura</h2>
        <p><strong>{summary.monthlyCents===null?"Preço a definir":formatBillingMoney(summary.monthlyCents)+" / mês"}</strong></p>
        <p role="status">{summary.status ? states[summary.status]??"Em conciliação" : "Ainda não contratado"}</p>
        {summary.renewalDue&&<p><CalendarDays size={16} aria-hidden="true"/> Próximo vencimento: {formatBillingDate(summary.renewalDue)}</p>}
        {summary.paidUntil&&<p>Período pago até: {formatBillingDate(summary.paidUntil)}</p>}
        {summary.status==="late"&&summary.graceUntil&&<p>Regularize até {formatBillingDate(summary.graceUntil)}.</p>}
        {summary.cancelAtPeriodEnd&&<p>{summary.cancellationPending?"Cancelamento em conciliação com o Asaas.":"Recorrência encerrada ao fim da vigência paga."}</p>}
        <p>Assinatura e vencimento independentes do plano principal. O acesso depende da confirmação do pagamento.</p>
        {summary.canContract&&<label><input type="checkbox" checked={confirmed} onChange={event=>setConfirmed(event.target.checked)}/> Confirmo a contratação mensal pelo valor acima.</label>}
        <div className="row">
          {!summary.status||summary.canContract?<button type="button" className="button" disabled={busy||!summary.canContract||!confirmed} onClick={()=>void action("contract")}>Contratar upgrade</button>:null}
          {summary.canInvoice&&<button type="button" className="kat-outline" disabled={busy} onClick={()=>void action("invoice")}>Ver cobrança</button>}
          <button type="button" className="kat-outline" disabled={busy} onClick={()=>{setError(false);setMessage("");void reload();}}>Atualizar situação</button>
        </div>
        {!summary.canContract&&!summary.canInvoice&&!summary.allowed&&<p><LockKeyhole size={16} aria-hidden="true"/> Contratação indisponível. Recurso em preparação e homologação.</p>}
        {summary.canCancel&&<details><summary>Cancelar recorrência</summary><p>As cobranças abertas serão removidas pelo Asaas. Pagamentos já feitos não serão estornados; a vigência paga permanece.</p><label><input type="checkbox" checked={cancelConfirm} onChange={e=>setCancelConfirm(e.target.checked)}/> Confirmo o encerramento da recorrência.</label><button type="button" className="kat-outline" disabled={busy||!cancelConfirm} onClick={()=>void action("cancel")}>Confirmar cancelamento</button></details>}
      </section>
      {pix&&<PixCheckout key={pix.id+pix.expirationDate} payment={pix} planName={info.title} busy={busy} onRefresh={()=>void action("invoice")} onClose={()=>setPix(null)}/>}
      {kind==="domain"&&(summary.allowed||summary.status)&&<DomainSettings db={db}/>}
      {kind==="bulk_ai"&&<BulkWorkspace db={db}/>}
      {kind==="google_feed"&&<GoogleFeedWorkspace db={db}/>}
      {kind!=="domain"&&kind!=="bulk_ai"&&kind!=="google_feed"&&summary.allowed&&<section className="card"><h2>Acesso autorizado</h2><p>O direito foi confirmado pelo servidor. A área operacional deste upgrade ainda está em implementação.</p></section>}
    </>}
  </div>;
}
