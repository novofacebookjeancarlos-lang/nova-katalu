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

  return <section className="card">
    <h2>Pedidos recebidos</h2>
    {!orders.length && <p>Nenhum pedido recebido.</p>}
    {orders.map(order => <details key={order.id} className="merchant-order" onToggle={event => {
      const open = event.currentTarget.open;
      setOpened(current => ({ ...current, [order.id]: open }));
    }}>
      <summary>{order.buyer} · {money(order.total_cents)} · {order.status === "requested" && order.confirmed_at ? "Confirmado" : statuses[order.status] ?? order.status}</summary>
      <p>{order.channel === "whatsapp" ? "WhatsApp" : "Online"} · {new Date(order.created_at).toLocaleString("pt-BR")}</p>
      <ul>{order.items.map(item => <li key={item.variant}>
        {item.quantity} × {item.name} · {item.label} · {money(item.price_cents)}
      </li>)}</ul>
      {opened[order.id] && <OrderContact db={db} shop={shop} order={order.id} contact={order.customer_id ?? null} onSaved={refresh} />}
      {order.channel === "whatsapp" && order.status === "requested" && !order.confirmed_at &&
        <button type="button" disabled={!!busy} onClick={() => void updateOrder(order, "confirm")}>
          {busy === order.id ? "Confirmando…" : "Confirmar pedido"}
        </button>}
      {order.channel === "whatsapp" && order.status === "requested" &&
        <button className="kat-outline" type="button" disabled={!!busy} onClick={() => void updateOrder(order, "cancel")}>Cancelar pedido</button>}
    </details>)}
  </section>;
}
