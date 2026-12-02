import { useEffect, useState, type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ArrowDownLeft, CalendarClock, CircleAlert, RotateCcw } from "lucide-react";
import { RippleButton } from "../../ui/vitrina/motion/ripple-button";
import { Metric,LoadingState,AnimatedNumber } from "../../ui/vitrina/dashboard";
import { money } from "../../lib/brand";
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
  const [page, setPage] = useState(1);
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
  }, [db, filters, page]);

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPage(1);
    setFilters({ start: String(form.get("start")), end: String(form.get("end")), status: String(form.get("status")), store: String(form.get("store")).trim() });
  }

  return <div className="control-report">
    <p>Mensalidades da plataforma, agrupadas pela data de vencimento. Os totais consideram o período e a loja selecionados.</p>
    <form className="control-filters" onSubmit={apply}>
      <label>Vencimento inicial<input type="date" name="start" required defaultValue={filters.start} /></label>
      <label>Vencimento final<input type="date" name="end" required defaultValue={filters.end} /></label>
      <label>Loja<input type="search" name="store" placeholder="Endereço da loja" /></label>
      <label>Situação<select name="status"><option value="">Todas</option>{Object.entries(statusLabels).map(([key,label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      <RippleButton className="control-secondary" type="submit" disabled={loading}>Aplicar filtros</RippleButton>
    </form>
    {error && <p role="alert">{error}</p>}
    {loading ? <LoadingState label="Consultando cobranças"/> : data && <>
      <div className="kd-metrics" data-columns="4">
        <Metric label="Pagas" value={<AnimatedNumber currency value={data.paid}/>} icon={<ArrowDownLeft size={18}/>} />
        <Metric label="A vencer" value={<AnimatedNumber currency value={data.pending}/>} icon={<CalendarClock size={18}/>} />
        <Metric label="Vencidas" value={<AnimatedNumber currency value={data.late}/>} icon={<CircleAlert size={18}/>} />
        <Metric label="Estornadas" value={<AnimatedNumber currency value={data.reversed}/>} icon={<RotateCcw size={18}/>} />
      </div>
      <Registry key={page} pageSize={30} columns={["Vencimento", "Loja", "Situação", "Valor", "Referência"]} empty="Nenhuma cobrança neste período."
        rows={data.rows.map(row => ({id: row.provider_payment_id, sortValues:[row.due_on,row.slug,row.status,row.amount_cents,row.provider_payment_id], cells: [
          localDate.format(new Date(row.due_on)), <a href={detailHref(row.slug)}>{row.slug}</a>,
          <span className="control-badge" data-status={row.status==="pending"&&row.due_on<civilDate.format()?"late":row.status}>{row.status === "pending" && row.due_on < civilDate.format() ? "Vencida" : statusLabels[row.status] ?? row.status}</span>,
          money(row.amount_cents), row.provider_payment_id,
        ]}))}/>
      {data.total > 30 && <nav aria-label="Páginas de cobranças" className="vt-pagination">
        <button type="button" disabled={page === 1} onClick={() => setPage(page - 1)}>Anterior</button>
        <span>{page} / {Math.ceil(data.total / 30)}</span>
        <button type="button" disabled={page * 30 >= data.total} onClick={() => setPage(page + 1)}>Próxima</button>
      </nav>}
    </>}
  </div>;
}
