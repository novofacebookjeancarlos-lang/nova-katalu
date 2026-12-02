import { Activity, CreditCard, Store, ShieldCheck, ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Search } from "lucide-react";
import { Metric, EmptyState, AnimatedNumber } from "../../ui/vitrina/dashboard";
import { useMemo,useState, type ReactNode } from "react";
import { money } from "../../lib/brand";
import type { Charge, ControlData } from "./repository";

type RegistryRow={id:string;cells:ReactNode[];sortValues?: (string|number)[]};
export function Registry({rows,columns,empty,pageSize=15}:{rows:RegistryRow[];columns:string[];empty:string;pageSize?:number}){
  const [page,setPage]=useState(1);
  const [sorting,setSorting]=useState<{index:number;desc:boolean}>();
  const sorted=useMemo(()=>{
    if(!sorting)return rows;
    return [...rows].sort((a,b)=>{
      const read=(r:RegistryRow)=>r.sortValues?.[sorting.index]??r.cells[sorting.index];
      const left=read(a),right=read(b);
      const delta=typeof left==="number"&&typeof right==="number"?left-right:String(left??"").localeCompare(String(right??""),"pt-BR",{numeric:true,sensitivity:"base"});
      return sorting.desc?-delta:delta;
    });
  },[rows,sorting]);
  const pages=Math.max(1,Math.ceil(sorted.length/pageSize)),current=Math.min(page,pages);
  const visible=sorted.slice((current-1)*pageSize,current*pageSize);
  if(!rows.length)return <div className="kd-panel"><EmptyState title={empty} description="Os registros disponíveis aparecerão nesta área."/></div>;
  const sortable=(index:number)=>rows.every(row=>row.sortValues?.[index]!==undefined||typeof row.cells[index]==="string"||typeof row.cells[index]==="number")&&columns[index]!=="Ações";
  return <div className="control-table-wrap"><table className="control-table" role="table">
    <thead role="rowgroup"><tr role="row">{columns.map((column,index)=><th role="columnheader" scope="col" key={column} aria-sort={sorting?.index===index?(sorting.desc?"descending":"ascending"):undefined}>{sortable(index)?<button type="button" className="ctrl-sort" onClick={()=>{setPage(1);setSorting({index,desc:sorting?.index===index?!sorting.desc:false});}}>{column}{sorting?.index===index?(sorting.desc?<ArrowDown size={13}/>:<ArrowUp size={13}/>):<ArrowUpDown size={13}/>}</button>:column}</th>)}</tr></thead>
    <tbody role="rowgroup">{visible.map(({id,cells})=><tr role="row" key={id}>{cells.map((cell,index)=>index===0?<th role="rowheader" scope="row" key={columns[index]}>{cell}</th>:<td role="cell" key={columns[index]}><span aria-hidden="true" className="control-cell-label">{columns[index]}</span><span>{cell}</span></td>)}</tr>)}</tbody></table>
    <nav className="ctrl-pagination" aria-label="Paginação dos registros"><small>{(current-1)*pageSize+1}–{Math.min(current*pageSize,rows.length)} de {rows.length} registros</small><div><button aria-label="Página anterior" type="button" disabled={current===1} onClick={()=>setPage(current-1)}><ChevronLeft size={17}/></button><span>{current} / {pages}</span><button aria-label="Próxima página" type="button" disabled={current===pages} onClick={()=>setPage(current+1)}><ChevronRight size={17}/></button></div></nav>
  </div>;
}

export function Overview({ stores, metrics, events }: ControlData) {
  return <>
    <div className="kd-metrics" data-columns="3">
      <Metric label="Lojas cadastradas" value={metrics.stores_total} icon={<Store size={18}/>} detail="Total da plataforma" action={<a href="/control?secao=lojas">Ver lojas</a>}/>
      <Metric label="Assinaturas ativas" value={metrics.subscriptions_active} icon={<ShieldCheck size={18}/>} detail="Confirmadas pelo sistema" action={<a href="/control?secao=lojas">Ver assinaturas</a>}/>
      <Metric label="Receita reconhecida" value={<AnimatedNumber value={metrics.paid_revenue_30d_cents} currency/>} icon={<CreditCard size={18}/>} detail="Cobranças pagas nos últimos 30 dias" action={<a href="/control?secao=cobrancas">Ver cobranças</a>}/>
    </div>
    <section className="control-activity"><h2><Activity size={18} aria-hidden="true" style={{display:"inline",verticalAlign:"middle",marginRight:8}}/>Últimas ações administrativas</h2>
      <History events={events.slice(0, 5)} stores={stores} />
    </section>
  </>;
}

const timestamp = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
const date = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "UTC" });
const chargeLabels: Record<string, string> = { paid: "Paga", pending: "Pendente", overdue: "Vencida", late: "Vencida", refunded: "Estornada", reversed: "Estornada", canceled: "Cancelada" };
const eventLabels: Record<string, string> = { suspended: "Suspensão", reactivated: "Reativação" };
const storeNames = (stores: ControlData["stores"]) => new Map(stores.map(store => [store.id, store.slug]));

export function Charges({ stores, charges }: { stores: ControlData["stores"]; charges: Charge[] }) {
  const names = storeNames(stores);
  return <Registry columns={["Vencimento", "Loja", "Situação", "Valor"]} empty="Nenhuma cobrança registrada."
    rows={charges.map(charge => ({ id: charge.provider_payment_id,
      cells: [date.format(new Date(charge.due_on)), names.get(charge.store_id) ?? charge.store_id,
        chargeLabels[charge.status] ?? charge.status, money(charge.amount_cents)] }))} />;
}

export function History({ stores, events }: Pick<ControlData, "stores" | "events">) {
  const names = storeNames(stores);
  const [search,setSearch]=useState("");
  const term=search.trim().toLocaleLowerCase("pt-BR");
  const filtered=events.filter(event=>[names.get(event.store_id)??event.store_id,event.reason,event.actor_id,eventLabels[event.action]??event.action].some(value=>value.toLocaleLowerCase("pt-BR").includes(term)));
  return <><div className="ctrl-search-row ctrl-history-search"><label className="ctrl-search"><Search size={17} aria-hidden="true"/><input type="search" aria-label="Buscar no histórico administrativo" placeholder="Loja, ação ou motivo" value={search} onChange={e=>setSearch(e.target.value)}/></label></div><Registry key={term} columns={["Data", "Loja", "Ação", "Motivo", "Operador"]} empty="Nenhuma alteração registrada."
    rows={filtered.map(event => ({ id: event.id, cells: [timestamp.format(new Date(event.occurred_at)),
      names.get(event.store_id) ?? event.store_id, eventLabels[event.action] ?? event.action, event.reason, event.actor_id], sortValues:[event.occurred_at,names.get(event.store_id)??event.store_id,event.action,event.reason,event.actor_id] }))} /></>;
}
