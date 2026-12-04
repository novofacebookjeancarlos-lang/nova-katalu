import { useEffect, useId, useState, type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ArrowDownLeft, CalendarClock, CircleAlert, RotateCcw, SlidersHorizontal, ChevronDown } from "lucide-react";
import { RippleButton } from "../../ui/vitrina/motion/ripple-button";
import { Metric,LoadingState,AnimatedNumber } from "../../ui/vitrina/dashboard";
import { money } from "../../lib/brand";
import { PaymentDetails } from "./payment-details";
import { Registry } from "./views";
import { detailHref } from "./insights";
import type { Charge } from "./repository";

type FinanceData = { paid: number; pending: number; late: number; reversed: number; total: number; rows: (Charge & { slug: string })[] };
const civilDate = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" });
const localDate = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC" });
const statusLabels: Record<string,string> = { paid: "Paga", pending: "Pendente", late: "Vencida", reversed: "Estornada", canceled: "Cancelada" };
const initialFilters = () => {
  const today = new Date(civilDate.format() + "T12:00:00Z");
  const start = new Date(today), end = new Date(today);
  start.setUTCDate(start.getUTCDate() - 89);
  end.setUTCDate(end.getUTCDate() + 30);
  return { start: start.toISOString().slice(0,10), end: end.toISOString().slice(0,10), status: "", store: "" };
};

export function Finance({ db }: { db: SupabaseClient }) {
  const [filters, setFilters] = useState(initialFilters);
  const [filtersOpen,setFiltersOpen]=useState(()=>typeof window==="undefined"||!window.matchMedia("(max-width: 900px)").matches);
  const filtersId=useId();
  const [draft,setDraft]=useState(initialFilters);
  const [invalid,setInvalid]=useState("");
  const [retry,setRetry]=useState(0);
  const [page, setPage] = useState(1);
  const [payment,setPayment]=useState<string>();
  const [data, setData] = useState<FinanceData>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    void Promise.resolve(db.rpc("control_finance", {
      start_on: filters.start, end_on: filters.end, charge_status: filters.status || null, search_slug: filters.store, page_number: page,
    })).then(result => {
      if (!active) return;
      if (result.error) throw result.error;
      setData(result.data);
    }).catch(() => {
      if (active) { setError("Não foi possível consultar as cobranças. Confira o período selecionado."); setData(undefined); }
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [db, filters, page,retry]);

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(!draft.start||!draft.end||draft.start>draft.end){setInvalid("A data inicial deve ser anterior ou igual à data final.");return;}
    setInvalid("");setPage(1);setFilters({...draft,store:draft.store.trim()});
  }

  return <div className="control-report control-finance">
    <div className="ctrl-report-intro"><h2>Receitas de assinaturas</h2><p>Mensalidades agrupadas pela data de vencimento. Os totais consideram o período e a loja da consulta aplicada.</p></div>
    <section className="ctrl-finance-filter-panel" aria-label="Filtros de cobranças">
      <button type="button" className="ctrl-finance-filter-toggle" aria-expanded={filtersOpen} aria-controls={filtersId} onClick={()=>setFiltersOpen(v=>!v)}><SlidersHorizontal size={17} aria-hidden="true"/><span>Filtros de cobranças<small>{localDate.format(new Date(filters.start))} a {localDate.format(new Date(filters.end))}{filters.status?` · ${statusLabels[filters.status]}`:""}{filters.store?` · ${filters.store}`:""}</small></span><ChevronDown size={17} aria-hidden="true" className="ctrl-finance-filter-chevron"/></button>
      <form id={filtersId} hidden={!filtersOpen} className="control-filters" onSubmit={apply}>
      <label>Vencimento inicial<input type="date" name="start" required value={draft.start} onChange={e=>setDraft({...draft,start:e.target.value})} /></label>
      <label>Vencimento final<input type="date" name="end" required value={draft.end} onChange={e=>setDraft({...draft,end:e.target.value})} /></label>
      <label>Loja<input type="search" name="store" placeholder="Endereço da loja" value={draft.store} onChange={e=>setDraft({...draft,store:e.target.value})} /></label>
      <label>Situação<select name="status" value={draft.status} onChange={e=>setDraft({...draft,status:e.target.value})}><option value="">Todas</option>{Object.entries(statusLabels).map(([key,label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      <div className="control-filter-actions">
        <RippleButton className="control-secondary" type="submit" disabled={loading}>Aplicar filtros</RippleButton>
        <button type="button" className="control-secondary" disabled={loading} onClick={()=>{const next=initialFilters();setDraft(next);setFilters(next);setPage(1);setInvalid("");}}>Limpar filtros</button>
      </div>
    </form>
      {invalid&&<p role="alert" className="ctrl-report-error">{invalid}</p>}
    </section>
    {error&&<div className="ctrl-report-error"><p role="alert">{error}</p><button type="button" className="control-secondary" onClick={()=>setRetry(n=>n+1)}>Tentar novamente</button></div>}
    {loading ? <LoadingState label="Consultando cobranças"/> : data && <>
      <div className="kd-metrics ctrl-finance-metrics" data-columns="4" aria-label="Resumo financeiro do período">
        <Metric label="Pagas" value={<AnimatedNumber currency value={data.paid}/>} icon={<ArrowDownLeft size={18}/>} />
        <Metric label="A vencer" value={<AnimatedNumber currency value={data.pending}/>} icon={<CalendarClock size={18}/>} />
        <Metric label="Vencidas" value={<AnimatedNumber currency value={data.late}/>} icon={<CircleAlert size={18}/>} />
        <Metric label="Estornadas" value={<AnimatedNumber currency value={data.reversed}/>} icon={<RotateCcw size={18}/>} />
      </div>
      <div className="ctrl-result-head"><div><h2>Cobranças do período</h2><p>{localDate.format(new Date(filters.start))} a {localDate.format(new Date(filters.end))} · {data.total} registros</p></div>{data.total>30&&<small>Ordenação restrita à página atual</small>}</div>
      <Registry key={page} pageSize={30} pagination={{page,total:data.total,onPageChange:setPage}} columns={["Vencimento", "Loja", "Situação", "Valor", "Referência"]} empty="Nenhuma cobrança neste período."
        rows={data.rows.map(row => ({id: row.provider_payment_id, sortValues:[row.due_on,row.slug,row.status,row.amount_cents,row.provider_payment_id], cells: [
          localDate.format(new Date(row.due_on)), <a href={detailHref(row.slug)}>{row.slug}</a>,
          <span className="control-badge" data-status={row.status==="pending"&&row.due_on<civilDate.format()?"late":row.status}>{row.status === "pending" && row.due_on < civilDate.format() ? "Vencida" : statusLabels[row.status] ?? row.status}</span>,
          money(row.amount_cents), <button type="button" className="control-secondary" onClick={()=>setPayment(row.provider_payment_id)}>Detalhes</button>,
        ]}))}/>
    </>}
    {payment&&<PaymentDetails db={db} id={payment} onClose={()=>setPayment(undefined)} onRefresh={()=>setRetry(n=>n+1)}/>}
  </div>;
}
