import { Store, ShieldCheck, ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Search, ArrowUpRight, Clock3, ShieldOff, History as HistoryIcon } from "lucide-react";
import { Metric, EmptyState, AnimatedNumber } from "../../ui/vitrina/dashboard";
import { useMemo,useState, type ReactNode } from "react";
import {motion,useReducedMotion} from "motion/react";
import type { ControlData } from "./repository";

type RegistryRow={id:string;cells:ReactNode[];sortValues?: (string|number)[]};
export function Registry({label,rows,columns,empty,pageSize=15,pagination}:{label:string;rows:RegistryRow[];columns:string[];empty:string;pageSize?:number;pagination?:{page:number;total:number;onPageChange:(page:number)=>void}}){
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
  return <div className="control-table-wrap"><table className="control-table" role="table" aria-label={label}>
    <thead role="rowgroup"><tr role="row">{columns.map((column,index)=><th role="columnheader" scope="col" key={column} data-table-actions={column==="Ações"?"":undefined} aria-sort={sorting?.index===index?(sorting.desc?"descending":"ascending"):undefined}>{sortable(index)?<button type="button" className="ctrl-sort" onClick={()=>{setPage(1);setSorting({index,desc:sorting?.index===index?!sorting.desc:false});}}>{column}{sorting?.index===index?(sorting.desc?<ArrowDown size={13}/>:<ArrowUp size={13}/>):<ArrowUpDown size={13}/>}</button>:column}</th>)}</tr></thead>
    <tbody role="rowgroup">{visible.map(({id,cells})=><tr role="row" key={id}>{cells.map((cell,index)=>index===0?<th role="rowheader" scope="row" key={columns[index]}>{cell}</th>:<td role="cell" key={columns[index]} data-table-actions={columns[index]==="Ações"?"":undefined}><span aria-hidden="true" className="control-cell-label">{columns[index]}</span><span>{cell}</span></td>)}</tr>)}</tbody></table>
    <nav className="ctrl-pagination" aria-label={`Paginação: ${label}`}><small>{(current-1)*pageSize+1}–{Math.min((current-1)*pageSize+visible.length,total)} de {total} registros</small><div><button aria-label="Página anterior" type="button" disabled={current===1} onClick={()=>changePage(current-1)}><ChevronLeft size={17}/></button><span>{current} / {pages}</span><button aria-label="Próxima página" type="button" disabled={current===pages} onClick={()=>changePage(current+1)}><ChevronRight size={17}/></button></div></nav>
  </div>;
}

export function Overview({ stores, events }: ControlData) {
  const reduce=useReducedMotion();
  const active=stores.filter(store=>!store.suspended_at).length;
  const suspended=stores.length-active;
  const distribution=[{label:"Sem suspensão administrativa",value:active,tone:"active"},{label:"Suspensas pelo Control",value:suspended,tone:"suspended"}];
  return <div className="ctrl-overview">
    <div className="ctrl-overview-main">
      <section className="ctrl-overview-highlight" aria-labelledby="control-highlight-heading"><div className="ctrl-overview-highlight-top"><span className="ctrl-overview-highlight-icon"><Store size={22}/></span><span>Gestão da plataforma</span></div><h2 id="control-highlight-heading">Lojas sem suspensão administrativa</h2><strong><AnimatedNumber value={active}/></strong><p>O acesso comercial é confirmado individualmente pelo contrato canônico de cada loja.</p><a href="/control?secao=lojas">Acompanhar lojas <ArrowUpRight size={16}/></a></section>
      <section className="ctrl-distribution kd-panel" aria-labelledby="control-distribution-heading"><header className="kd-panel-head"><div><h2 id="control-distribution-heading">Situação das lojas</h2><p>Distribuição dos registros carregados</p></div><a href="/control?secao=lojas">Ver lojas <ArrowUpRight size={15}/></a></header><div className="ctrl-distribution-body"><div className="ctrl-distribution-total"><strong><AnimatedNumber value={stores.length}/></strong><small>lojas na consulta</small></div><div className="ctrl-distribution-bar" aria-hidden="true">{distribution.filter(d=>d.value>0).map(d=><motion.span key={d.tone} data-tone={d.tone} initial={reduce?false:{scaleX:0}} animate={{scaleX:1}} transition={{duration:reduce?0:.65}} style={{width:d.value/Math.max(1,stores.length)*100+"%"}}/>)}</div><dl className="ctrl-distribution-legend">{distribution.map(d=><div key={d.tone}><dt><i data-tone={d.tone}/>{d.label}</dt><dd>{d.value}</dd></div>)}</dl></div></section>
    </div>
    <div className="kd-metrics" data-columns="3">
      <Metric label="Lojas cadastradas" value={stores.length} icon={<Store size={18}/>} detail="Registros consultados" action={<a href="/control?secao=lojas">Ver lojas</a>}/>
      <Metric label="Suspensões administrativas" value={suspended} icon={<ShieldOff size={18}/>} detail="Bloqueios pelo Control" action={<a href="/control?secao=lojas">Ver lojas</a>}/>
      <Metric label="Eventos administrativos" value={events.length} icon={<HistoryIcon size={18}/>} detail="Registros recentes" action={<a href="/control?secao=auditoria">Ver auditoria</a>}/>
    </div>
    <section className="ctrl-recent kd-panel" aria-labelledby="ctrl-recent-title"><header className="kd-panel-head"><div><h2 id="ctrl-recent-title">Atividade administrativa</h2><p>Últimas alterações registradas no histórico</p></div><a href="/control?secao=auditoria">Ver histórico <ArrowUpRight size={15}/></a></header>
      {events.length?<ul>{events.slice(0,5).map(event=><li key={event.id}><span className="ctrl-event-icon" data-tone={event.action==="suspended"?"danger":"success"}>{event.action==="suspended"?<ShieldOff size={18}/>:<ShieldCheck size={18}/>}</span><div><strong>{eventLabels[event.action]??event.action} · {stores.find(store=>store.id===event.store_id)?.slug??event.store_id}</strong><small>{event.reason}</small></div><time dateTime={event.occurred_at}><Clock3 size={13}/>{timestamp.format(new Date(event.occurred_at))}</time></li>)}</ul>:<EmptyState title="Nenhuma alteração registrada." description="Ações administrativas aparecerão neste histórico."/>}
    </section>
  </div>;
}

const timestamp = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
const eventLabels: Record<string, string> = { suspended: "Suspensão", reactivated: "Reativação" };
const storeNames = (stores: ControlData["stores"]) => new Map(stores.map(store => [store.id, store.slug]));

export function History({ stores, events }: Pick<ControlData, "stores" | "events">) {
  const names = storeNames(stores);
  const [search,setSearch]=useState("");
  const term=search.trim().toLocaleLowerCase("pt-BR");
  const filtered=events.filter(event=>[names.get(event.store_id)??event.store_id,event.reason,event.actor_id,eventLabels[event.action]??event.action].some(value=>value.toLocaleLowerCase("pt-BR").includes(term)));
  return <><div className="ctrl-search-row ctrl-history-search"><label className="ctrl-search"><Search size={17} aria-hidden="true"/><input type="search" aria-label="Buscar no histórico administrativo" placeholder="Loja, ação ou motivo" value={search} onChange={e=>setSearch(e.target.value)}/></label></div><Registry label="Histórico anterior de lojas" key={term} columns={["Data", "Loja", "Ação", "Motivo", "Operador"]} empty="Nenhuma alteração registrada."
    rows={filtered.map(event => ({ id: event.id, cells: [timestamp.format(new Date(event.occurred_at)),
      names.get(event.store_id) ?? event.store_id, eventLabels[event.action] ?? event.action, event.reason, event.actor_id], sortValues:[event.occurred_at,names.get(event.store_id)??event.store_id,event.action,event.reason,event.actor_id] }))} /></>;
}
