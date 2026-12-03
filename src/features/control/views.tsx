import { Activity, CreditCard, Store, ShieldCheck, ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Search, ArrowUpRight, Clock3, ShieldOff, CheckCircle2 } from "lucide-react";
import { Metric, EmptyState, AnimatedNumber } from "../../ui/vitrina/dashboard";
import { useMemo,useState, type ReactNode } from "react";
import {motion,useReducedMotion} from "motion/react";
import { money } from "../../lib/brand";
import type { Charge, ControlData } from "./repository";

type RegistryRow={id:string;cells:ReactNode[];sortValues?: (string|number)[]};
export function Registry({rows,columns,empty,pageSize=15,pagination}:{rows:RegistryRow[];columns:string[];empty:string;pageSize?:number;pagination?:{page:number;total:number;onPageChange:(page:number)=>void}}){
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
  const total=pagination?.total??sorted.length;
  const pages=Math.max(1,Math.ceil(total/pageSize)),current=pagination?.page??Math.min(page,pages);
  const changePage=pagination?.onPageChange??setPage;
  const visible=pagination?sorted:sorted.slice((current-1)*pageSize,current*pageSize);
  if(!rows.length)return <div className="kd-panel"><EmptyState title={empty} description="Os registros disponíveis aparecerão nesta área."/></div>;
  const sortable=(index:number)=>rows.every(row=>row.sortValues?.[index]!==undefined||typeof row.cells[index]==="string"||typeof row.cells[index]==="number")&&columns[index]!=="Ações";
  return <div className="control-table-wrap"><table className="control-table" role="table">
    <thead role="rowgroup"><tr role="row">{columns.map((column,index)=><th role="columnheader" scope="col" key={column} aria-sort={sorting?.index===index?(sorting.desc?"descending":"ascending"):undefined}>{sortable(index)?<button type="button" className="ctrl-sort" onClick={()=>{setPage(1);setSorting({index,desc:sorting?.index===index?!sorting.desc:false});}}>{column}{sorting?.index===index?(sorting.desc?<ArrowDown size={13}/>:<ArrowUp size={13}/>):<ArrowUpDown size={13}/>}</button>:column}</th>)}</tr></thead>
    <tbody role="rowgroup">{visible.map(({id,cells})=><tr role="row" key={id}>{cells.map((cell,index)=>index===0?<th role="rowheader" scope="row" key={columns[index]}>{cell}</th>:<td role="cell" key={columns[index]}><span aria-hidden="true" className="control-cell-label">{columns[index]}</span><span>{cell}</span></td>)}</tr>)}</tbody></table>
    <nav className="ctrl-pagination" aria-label="Paginação dos registros"><small>{(current-1)*pageSize+1}–{Math.min((current-1)*pageSize+visible.length,total)} de {total} registros</small><div><button aria-label="Página anterior" type="button" disabled={current===1} onClick={()=>changePage(current-1)}><ChevronLeft size={17}/></button><span>{current} / {pages}</span><button aria-label="Próxima página" type="button" disabled={current===pages} onClick={()=>changePage(current+1)}><ChevronRight size={17}/></button></div></nav>
  </div>;
}

export function Overview({ stores, metrics, events }: ControlData) {
  const reduce=useReducedMotion();
  const active=stores.filter(store=>!store.suspended_at&&store.subscription==="active").length;
  const suspended=stores.filter(store=>!!store.suspended_at).length;
  const other=stores.length-active-suspended;
  const distribution=[{label:"Assinatura ativa",value:active,tone:"active"},{label:"Suspensas pelo Control",value:suspended,tone:"suspended"},{label:"Demais situações",value:other,tone:"other"}];
  return <div className="ctrl-overview">
    <div className="ctrl-overview-main">
      <section className="ctrl-revenue" aria-labelledby="control-revenue-heading"><div className="ctrl-revenue-top"><span className="ctrl-revenue-icon"><CreditCard size={22}/></span><span>Últimos 30 dias</span></div><h2 id="control-revenue-heading">Receita reconhecida</h2><strong><AnimatedNumber value={metrics.paid_revenue_30d_cents} currency/></strong><p>{metrics.paid_charges_30d} cobranças pagas no período</p><a href="/control?secao=cobrancas">Ver financeiro <ArrowUpRight size={16}/></a></section>
      <section className="ctrl-distribution kd-panel" aria-labelledby="control-distribution-heading"><header className="kd-panel-head"><div><h2 id="control-distribution-heading">Situação das lojas</h2><p>Distribuição dos registros carregados</p></div><a href="/control?secao=lojas">Ver lojas <ArrowUpRight size={15}/></a></header><div className="ctrl-distribution-body"><div className="ctrl-distribution-total"><strong><AnimatedNumber value={stores.length}/></strong><small>lojas na consulta</small></div><div className="ctrl-distribution-bar" aria-hidden="true">{distribution.filter(d=>d.value>0).map(d=><motion.span key={d.tone} data-tone={d.tone} initial={reduce?false:{scaleX:0}} animate={{scaleX:1}} transition={{duration:reduce?0:.65}} style={{width:d.value/Math.max(1,stores.length)*100+"%"}}/>)}</div><dl className="ctrl-distribution-legend">{distribution.map(d=><div key={d.tone}><dt><i data-tone={d.tone}/>{d.label}</dt><dd>{d.value}</dd></div>)}</dl></div></section>
    </div>
    <div className="kd-metrics" data-columns="3">
      <Metric label="Lojas cadastradas" value={metrics.stores_total} icon={<Store size={18}/>} detail="Total da plataforma" action={<a href="/control?secao=lojas">Ver lojas</a>}/>
      <Metric label="Assinaturas ativas" value={metrics.subscriptions_active} icon={<ShieldCheck size={18}/>} detail="Confirmadas pelo sistema" action={<a href="/control?secao=lojas">Ver assinaturas</a>}/>
      <Metric label="Cobranças pagas" value={metrics.paid_charges_30d} icon={<CheckCircle2 size={18}/>} detail="Nos últimos 30 dias" action={<a href="/control?secao=cobrancas">Ver cobranças</a>}/>
    </div>
    <section className="ctrl-recent kd-panel" aria-labelledby="ctrl-recent-title"><header className="kd-panel-head"><div><h2 id="ctrl-recent-title">Atividade administrativa</h2><p>Últimas alterações registradas no histórico</p></div><a href="/control?secao=auditoria">Ver histórico <ArrowUpRight size={15}/></a></header>
      {events.length?<ul>{events.slice(0,5).map(event=><li key={event.id}><span className="ctrl-event-icon" data-tone={event.action==="suspended"?"danger":"success"}>{event.action==="suspended"?<ShieldOff size={18}/>:<ShieldCheck size={18}/>}</span><div><strong>{eventLabels[event.action]??event.action} · {stores.find(store=>store.id===event.store_id)?.slug??event.store_id}</strong><small>{event.reason}</small></div><time dateTime={event.occurred_at}><Clock3 size={13}/>{timestamp.format(new Date(event.occurred_at))}</time></li>)}</ul>:<EmptyState title="Nenhuma alteração registrada." description="Ações administrativas aparecerão neste histórico."/>}
    </section>
  </div>;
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
