import { useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { OrderContact } from "./order-contact";
import { money } from "../../lib/brand";

type Item = { variant: string; name: string; label: string; quantity: number; price_cents: number };
export type Order = {
  id: string; channel: string; status: string; buyer: string; created_at: string;
  customer_id?: string | null; total_cents: number; items: Item[]; confirmed_at: string | null;
};

const statuses: Record<string, string> = {
  requested: "Solicitado", pending: "Aguardando pagamento", paid: "Pago", canceled: "Cancelado",
};

export function Orders({ db, shop, orders, refresh, notify }: {
  db: SupabaseClient; shop: string; orders: Order[];
  refresh: () => Promise<void>; notify: (message: string) => void;
}) {
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState<string>();
  async function updateOrder(order: Order, action: "confirm" | "cancel") {
    const canceling = action === "cancel";
    const prompt = canceling ? "Cancelar o pedido? Se houve baixa, os itens voltarão ao estoque." : "Confirmar o pedido e dar baixa no estoque?";
    if (busy || !window.confirm(prompt)) return;
    setBusy(order.id);
    try {
      const { error } = await db.rpc(canceling ? "cancel_whatsapp_order" : "confirm_whatsapp_order", { shop, order_id: order.id });
      if (error) return notify(error.message);
      notify(canceling ? "Pedido cancelado." : "Pedido confirmado e estoque atualizado.");
      await refresh();
    } catch {
      notify(canceling ? "Não foi possível cancelar o pedido." : "Não foi possível confirmar o pedido.");
    } finally {
      setBusy(undefined);
    }
  }

  return <div className="vr-module vr-orders">
    <header className="vr-module-heading">
      <div><h1>Pedidos</h1><p>Acompanhe solicitações e confirme as vendas da sua loja.</p></div>
    </header>
    <section className="card vr-module-card">
      <div className="vr-section-heading"><div><h2>Pedidos recebidos</h2><p>Selecione um pedido para ver os detalhes.</p></div><span>{orders.length} pedidos</span></div>
      {!orders.length ? <p className="vr-empty-state">Nenhum pedido recebido.</p> :
        <div className="vr-order-list">
          <div className="vr-order-labels" aria-hidden="true"><span>Cliente</span><span>Data</span><span>Total</span><span>Situação</span><span>Detalhes</span></div>
          {orders.map(order => {
            const status = order.status === "requested" && order.confirmed_at ? "Confirmado" : statuses[order.status] ?? order.status;
            const waiting = order.status === "requested" && !order.confirmed_at;
            return <details key={order.id} className="vr-order-row" onToggle={event => {
              const open = event.currentTarget.open;
              setOpened(current => ({ ...current, [order.id]: open }));
            }}>
              <summary>
                <strong>{order.buyer}</strong>
                <time dateTime={order.created_at}>{new Date(order.created_at).toLocaleDateString("pt-BR")}</time>
                <strong>{money(order.total_cents)}</strong>
                <span className="vr-status" data-state={waiting ? "pending" : order.status === "canceled" ? "suspended" : "active"}>{status}</span>
                <span className="vr-order-open">Ver pedido</span>
              </summary>
              <div className="vr-order-details">
                <p>{order.channel === "whatsapp" ? "WhatsApp" : "Loja virtual"} · {new Date(order.created_at).toLocaleString("pt-BR")}</p>
                <h3>Itens do pedido</h3>
                <ul>{order.items.map(item => <li key={item.variant}>{item.quantity} × {item.name} · {item.label} · {money(item.price_cents)}</li>)}</ul>
                {opened[order.id] && <OrderContact db={db} shop={shop} order={order.id} contact={order.customer_id ?? null} onSaved={refresh} />}
                <div className="vr-order-actions">
                  {order.channel === "whatsapp" && waiting &&
                    <button type="button" disabled={!!busy} onClick={() => void updateOrder(order, "confirm")}>
                      {busy === order.id ? "Confirmando…" : "Confirmar pedido"}
                    </button>}
                  {order.channel === "whatsapp" && order.status === "requested" &&
                    <button className="vr-danger-button" type="button" disabled={!!busy} onClick={() => void updateOrder(order, "cancel")}>Cancelar pedido</button>}
                </div>
              </div>
            </details>;
          })}
        </div>}
    </section>
  </div>;
}
