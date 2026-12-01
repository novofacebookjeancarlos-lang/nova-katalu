import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import "./sales-report.css";
import "../../ui/vitrina/management.css";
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

  return <section className="vt-management finance-report">
    <header><div><h2>Vendas confirmadas</h2><p>Pedidos pagos online e confirmados pelo WhatsApp.</p></div>
      <label>Período <select value={days} onChange={event => setDays(Number(event.target.value))}>
        {[7, 30, 90].map(period => <option key={period} value={period}>Últimos {period} dias</option>)}
      </select></label>
    </header>
    {error ? <p role="alert">Não foi possível carregar o faturamento.</p> : !rows ? <p role="status">Carregando faturamento…</p> : <>
      <dl className="finance-metrics">
        <div><dt>Valor bruto</dt><dd>{money(total)}</dd></div>
        <div><dt>Pedidos confirmados</dt><dd>{count}</dd></div>
        <div><dt>Ticket médio</dt><dd>{count ? money(Math.round(total / count)) : "—"}</dd></div>
        <div><dt>Lucro bruto estimado</dt><dd>{count > missing ? money(margin) : "—"}</dd></div>
      </dl>
      {missing > 0 && <p>{missing} pedido(s) sem custo registrado ficaram fora do cálculo do lucro.</p>}
      <div className="vt-list">
        <div className="vt-toolbar"><h3>Vendas por canal</h3></div>
        {rows.length ? <div className="vt-scroll"><table>
          <thead><tr><th scope="col">Canal</th><th scope="col">Pedidos</th><th scope="col">Valor bruto</th></tr></thead>
          <tbody>{rows.map(row => <tr key={row.channel}>
            <th scope="row">{row.channel === "whatsapp" ? "WhatsApp" : "Loja virtual"}</th>
            <td>{row.order_count}</td><td>{money(row.total_cents)}</td>
          </tr>)}</tbody>
        </table></div> : <p>Nenhuma venda confirmada neste período.</p>}
      </div>
      <p className="finance-note">O lucro bruto considera o custo dos produtos, antes de taxas, frete, tributos e despesas.</p>
    </>}
  </section>;
}
