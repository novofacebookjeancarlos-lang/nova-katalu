import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { UiIsland, Stack, PageHeader, Card, Field, Select, Skeleton, DataList, State, InlineNotice } from "../../ui";

import { money } from "../../lib/brand";
import { FinanceMetrics } from "./finance-metrics";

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

  return <UiIsland><Stack><PageHeader title="Vendas confirmadas" description="Pedidos pagos online e confirmados pelo WhatsApp." action={<Field label="Período"><Select value={days} onChange={event=>setDays(Number(event.target.value))}>{[7,30,90].map(period=><option key={period} value={period}>Últimos {period} dias</option>)}</Select></Field>}/>
    {error?<InlineNotice tone="danger">Não foi possível carregar o faturamento.</InlineNotice>:!rows?<Card><Skeleton label="Carregando faturamento"/></Card>:<>
      <FinanceMetrics items={[
        {label:"Valor bruto",value:money(total),detail:"Receita confirmada"},
        {label:"Pedidos confirmados",value:count,detail:"Quantidade no período"},
        {label:"Ticket médio",value:count?money(Math.round(total/count)):"—",detail:"Média por pedido confirmado"},
        {label:"Lucro bruto estimado",value:count>missing?money(margin):"—",detail:"Antes das despesas e tributos"}
      ]}/>
      {missing > 0 && <p>{missing} pedido(s) sem custo registrado ficaram fora do cálculo do lucro.</p>}
      <Card title="Vendas por canal">{rows.length?<DataList caption="Vendas por canal" rows={rows} rowKey={row=>row.channel} columns={[{key:"channel",label:"Canal",render:row=>row.channel==="whatsapp"?"WhatsApp":"Loja virtual"},{key:"count",label:"Pedidos",render:row=>row.order_count},{key:"total",label:"Valor bruto",render:row=>money(row.total_cents)}]}/>:<State kind="empty" title="Nenhuma venda confirmada" description="Não há vendas no período selecionado."/>}</Card>
      <p className="ui-muted">O lucro bruto considera o custo dos produtos, antes de taxas, frete, tributos e despesas.</p>
    </>}
  </Stack></UiIsland>;
}
