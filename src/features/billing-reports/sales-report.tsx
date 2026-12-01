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

  return <section className="card">
    <h2>Vendas confirmadas da loja</h2>
    <p>Pedidos online pagos e pedidos WhatsApp confirmados pelo lojista.</p>
    <label>Período <select value={days} onChange={event => setDays(Number(event.target.value))}>
      {[7, 30, 90].map(days => <option key={days} value={days}>Últimos {days} dias</option>)}
    </select></label>
    {error ? <p role="alert">Não foi possível carregar o faturamento.</p> : !rows ? <p role="status">Carregando faturamento…</p> :
      <>
        <dl className="row">
          <div><dt>Valor bruto</dt><dd>{money(total)}</dd></div>
          <div><dt>Pedidos</dt><dd>{count}</dd></div>
          <div><dt>Ticket médio</dt><dd>{money(count ? Math.round(total / count) : 0)}</dd></div>
          <div><dt>Lucro bruto estimado</dt><dd>{count > missing ? money(margin) : "—"}</dd></div>
        </dl>
        {missing > 0 && <p>{missing} pedido(s) sem custo registrado ficaram fora do cálculo do lucro.</p>}
        <p>O lucro bruto considera o custo dos produtos, antes de taxas, frete, tributos e despesas.</p>
        <ul>{rows.map(row => <li key={row.channel}>{row.channel === "whatsapp" ? "WhatsApp" : "Loja virtual"} · {row.order_count} · {money(row.total_cents)}</li>)}</ul>
      </>}
  </section>;
}
