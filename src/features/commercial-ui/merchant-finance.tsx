import {useCallback,useEffect,useRef,useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {ActionButton,InlineStatus,Panel} from "../../ui/vitrina/primitives";
import {ActionBar} from "../../ui/vitrina/primitives";
import {merchantFinance,cancelPlan,commercialError} from "./client";
import {money,shortDate,commercialOfferName,commercialPaymentStatusLabel,type MerchantFinance} from "./contracts";

export function MerchantFinancePanel({db,subscriptionId,paid,onRefresh}:{db:SupabaseClient;subscriptionId:string;paid:boolean;onRefresh:()=>void}){
 const [finance,setFinance]=useState<MerchantFinance|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(false),[reason,setReason]=useState(""),[confirm,setConfirm]=useState(false),[open,setOpen]=useState(false);
 const attempt=useRef<{id:string;reason:string}|null>(null);
 const load=useCallback(async()=>{try{const f=await merchantFinance(db);if(f.subscriptionId!==subscriptionId)throw Error("COMMERCIAL_FINANCE_SCOPE");setFinance(f);setError("");}catch(e){setFinance(null);setError(commercialError(e));}},[db,subscriptionId]);
 useEffect(()=>{void load();},[load]);
 async function cancel(){if(busy||!confirm||reason.trim().length<8||!finance||finance.cancellation)return;setBusy(true);setError("");
  try{attempt.current??={id:crypto.randomUUID(),reason:reason.trim()};await cancelPlan(db,attempt.current.id,attempt.current.reason);setOpen(false);setConfirm(false);await load();onRefresh();}
  catch(e){setError(commercialError(e));}finally{setBusy(false);}
 }
 return <Panel title="Financeiro da assinatura" description="Acompanhe os pagamentos confirmados e a próxima cobrança, quando disponível.">
  {error&&<InlineStatus tone="warning">{error} <ActionButton variant="secondary" onClick={()=>void load()}>Consultar novamente</ActionButton></InlineStatus>}
  {!finance&&!error&&<p role="status">Consultando cobranças verificadas…</p>}
  {finance&&<>
   {paid&&<div className="commercial-summary"><div><span>Valor mensal coberto</span><strong>{money(finance.currentMonthlyCents)}</strong></div><div><span>Próxima mensalidade</span><strong>{finance.futureMonthlyCents===null?"Não confirmada":money(finance.futureMonthlyCents)}</strong></div><div><span>Próximo vencimento</span><strong>{shortDate(finance.nextDueOn)}</strong></div></div>}
   {(finance.syncReview||finance.recurrencePending)&&<InlineStatus tone="info">A atualização da recorrência está em conciliação. Aguarde a confirmação antes de efetuar outro pagamento.</InlineStatus>}
   {finance.cancellation?<InlineStatus tone="info">Cancelamento para {shortDate(finance.cancellation.effectiveOn)}. {finance.cancellation.providerVerified?"Confirmado no provedor.":"Aguardando confirmação do provedor."} A cobertura paga não é revogada antecipadamente.</InlineStatus>:paid&&finance.financialStatus!=="canceled"&&<ActionBar><ActionButton variant="secondary" onClick={()=>setOpen(v=>!v)}>Cancelar na próxima renovação</ActionButton></ActionBar>}
   {open&&!finance.cancellation&&<div className="commercial-pending"><label>Motivo do cancelamento<textarea value={reason} disabled={busy||!!attempt.current} maxLength={240} onChange={e=>setReason(e.target.value)}/></label><label><input type="checkbox" checked={confirm} onChange={e=>setConfirm(e.target.checked)}/> Confirmo que solicito o cancelamento da próxima renovação.</label><ActionButton busy={busy} feedback={{busyLabel:"Solicitando cancelamento…"}} disabled={!confirm||reason.trim().length<8} onClick={()=>void cancel()}>Confirmar cancelamento</ActionButton><ActionButton variant="secondary" disabled={busy} onClick={()=>setOpen(false)}>Voltar</ActionButton></div>}
   <h3 className="commercial-section-title">Últimas cobranças</h3>
   {!finance.invoices.length&&<p>Nenhuma cobrança verificada.</p>}
   {finance.invoices.map(i=><article className="commercial-pending commercial-invoice" key={i.payment_id}><div className="commercial-invoice-heading"><strong>{money(i.amount_cents)}</strong><span>{shortDate(i.due_on)} · {commercialPaymentStatusLabel(i.provider_status)} {i.result==="applied"?"":"(em conciliação)"}</span></div>{(i.refund_done_cents??0)>0&&<p>Estornado: {money(i.refund_done_cents!)}</p>}{i.lines.length>0&&<ul className="commercial-quote-list">{i.lines.map((line,k)=><li key={line.offerCode+":"+k}><span>{commercialOfferName(line.offerCode)} · {line.quantity} un.</span><strong>{money(line.allocatedCents)}</strong></li>)}</ul>}</article>)}
  </>}
 </Panel>;
}
