import {ActionButton} from "../../ui/vitrina/primitives";
import {useEffect,useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {LoadingState} from "../../ui/vitrina/dashboard";
import {money} from "../../lib/brand";
import {PaymentDetails} from "./payment-details";
import {Registry} from "./views";
import {detailHref} from "./insights";
import {timeLabel} from "./platform-operations-types";

const reasons={
 webhook:"Webhook com falha",
 pending:"Cobrança vencida",
 release:"Liberação pendente",
} as const;
const statuses:Record<string,string>={paid:"Paga",pending:"Pendente",late:"Vencida",reversed:"Estornada",canceled:"Cancelada"};
type Reason=keyof typeof reasons;
type Item={
 id:string;priority:number;reason:Reason;payment_id:string|null;slug:string|null;status:string|null;
 amount_cents:number|null;due_on:string|null;attention_since:string;can_reconcile:boolean;
};
type Queue={total:number;rows:Item[]};

export function ReconciliationQueue({db}:{db:SupabaseClient}){
 const [filter,setFilter]=useState<Reason|"all">("all");
 const [page,setPage]=useState(1),[refresh,setRefresh]=useState(0);
 const [payment,setPayment]=useState<string>();
 const [data,setData]=useState<Queue>(),[busy,setBusy]=useState(true),[error,setError]=useState(false);

 useEffect(()=>{
  let active=true;
  setBusy(true);setError(false);
  void Promise.resolve(db.rpc("control_billing_reconciliation",{page_number:page,queue_filter:filter})).then(result=>{
   if(!active)return;
   if(result.error||!result.data)throw Error("QUEUE");
   const queue:Queue=result.data;
   const last=Math.max(1,Math.ceil(queue.total/30));
   if(page>last)setPage(last);
   else setData(queue);
  }).catch(()=>{
   if(active){setData(undefined);setError(true);}
  }).finally(()=>{if(active)setBusy(false);});
  return ()=>{active=false;};
 },[db,filter,page,refresh]);

 return <div className="control-report">
  <div className="ctrl-registry-head">
   <div><h2>Fila de conciliação do Asaas</h2><p>Revise webhooks com falha, cobranças vencidas e contratos aguardando liberação.</p></div>
   <ActionButton type="button" variant="secondary" busy={busy} feedback={{busyLabel:"Atualizando…",errorLabel:"Tentar novamente",failed:error}} onClick={()=>setRefresh(value=>value+1)}>Atualizar</ActionButton>
  </div>
  <div className="control-filters"><label>Tipo de pendência
   <select value={filter} onChange={event=>{setFilter(event.target.value as Reason|"all");setPage(1);}}>
    <option value="all">Todas</option>
    {Object.entries(reasons).map(([id,label])=><option key={id} value={id}>{label}</option>)}
   </select>
  </label></div>
  {busy?<LoadingState label="Consultando pendências do Asaas"/>:error?
   <p role="alert" className="ctrl-error">Não foi possível consultar a fila. Use Atualizar para tentar novamente.</p>:data&&
   <Registry label="Fila de conciliação" key={page+":"+filter} pageSize={30} pagination={{page,total:data.total,onPageChange:setPage}}
    columns={["Pendência","Loja","Situação no banco","Valor","Desde","Ação"]} empty="Nenhuma pendência neste filtro."
    rows={data.rows.map(row=>({
     id:row.id,
     sortValues:[row.priority,row.slug??"",row.status??"",row.amount_cents??0,row.attention_since,""],
     cells:[reasons[row.reason],row.slug?<a href={detailHref(row.slug)}>{row.slug}</a>:"Sem vínculo local",
      row.status?statuses[row.status]??"Em revisão":"Aguardando conferência",row.amount_cents===null?"—":money(row.amount_cents),
      timeLabel(row.attention_since),row.can_reconcile&&row.payment_id?
       <div className="account-actions">
        <button type="button" className="control-secondary" onClick={()=>setPayment(row.payment_id??undefined)}>Revisar cobrança</button>
        {row.reason==="release"&&row.slug&&<a href={detailHref(row.slug)}>Ver contrato</a>}
       </div>:
       row.slug?<a href={detailHref(row.slug)}>Ver contrato da loja</a>:
       <span>Verificar no Asaas<br/><small>{row.payment_id}</small></span>],
    }))}/>}
  {payment&&<PaymentDetails db={db} id={payment} reconcileOnly onClose={()=>setPayment(undefined)} onRefresh={()=>setRefresh(value=>value+1)}/>}
 </div>;
}
