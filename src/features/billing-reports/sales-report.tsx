import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { money } from "../../lib/brand";

type ChannelSummary = { channel: string; order_count: number; total_cents: number; gross_margin_cents: number | null; missing_cost_count: number };

export function SalesReport({ db, shop }: { db: SupabaseClient; shop: string }) {
  const [days, setDays] = useState(30);
  const [rows, setRows] = useState<ChannelSummary[]>();
  const [error, setError] = useState(false);
  useEffect(() => {
    let current = true;
    setRows(undefined);
    setError(false);
    void db.rpc("sales_margin", { shop, period_days: days }).then(({ data, error }) => {
      if (!current) return;
      setError(!!error);
      setRows(data ?? []);
    });
    return () => { current = false; };
  }, [db, shop, days]);
  const total = rows?.reduce((sum, row) => sum + row.total_cents, 0) ?? 0;
  const count = rows?.reduce((sum, row) => sum + row.order_count, 0) ?? 0;

  const margin = rows?.reduce((sum, row) => sum + (row.gross_margin_cents ?? 0), 0) ?? 0;
  const missing = rows?.reduce((sum, row) => sum + row.missing_cost_count, 0) ?? 0;

  return <div className="vr-module vr-finance">
    <header className="vr-module-heading"><div><h1>Faturamento</h1><p>Visão financeira dos pedidos confirmados da sua loja.</p></div>
      <label>Período<select value={days} onChange={event => setDays(Number(event.target.value))}>
        {[7, 30, 90].map(value => <option key={value} value={value}>Últimos {value} dias</option>)}
      </select></label>
    </header>
    {error ? <section className="card" role="alert">Não foi possível carregar o faturamento.</section>
      : !rows ? <p role="status">Carregando faturamento…</p> : <>
        <div className="vr-finance-metrics">
          <article className="card"><span>Valor bruto</span><strong>{money(total)}</strong><small>Vendas confirmadas</small></article>
          <article className="card"><span>Pedidos</span><strong>{count}</strong><small>Pedidos no período</small></article>
          <article className="card"><span>Ticket médio</span><strong>{money(count ? Math.round(total / count) : 0)}</strong><small>Valor médio por pedido</small></article>
          <article className="card"><span>Lucro bruto estimado</span><strong>{count > missing ? money(margin) : "—"}</strong><small>Antes de despesas e taxas</small></article>
        </div>
        <section className="card vr-module-card">
          <div className="vr-section-heading"><div><h2>Vendas por canal</h2><p>Pedidos pagos online e pedidos WhatsApp confirmados.</p></div></div>
          {missing > 0 && <p className="vr-finance-note">{missing} pedido(s) sem custo registrado ficaram fora do cálculo de lucro.</p>}
          <div className="merchant-table-wrap"><table className="merchant-table vr-finance-table">
            <thead><tr><th scope="col">Canal</th><th scope="col">Pedidos</th><th scope="col">Valor bruto</th></tr></thead>
            <tbody>{rows.map(row => <tr key={row.channel}><td>{row.channel === "whatsapp" ? "WhatsApp" : "Loja virtual"}</td>
              <td>{row.order_count}</td><td>{money(row.total_cents)}</td></tr>)}</tbody>
          </table></div>
          <p className="vr-help">O lucro bruto considera o custo dos produtos, antes de taxas, frete, tributos e despesas.</p>
        </section>
      </>}
  </div>;
}
