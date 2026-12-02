import { useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Dialog } from "../../ui/vitrina/dialog";
import { OrderContact } from "./order-contact";
import { money } from "../../lib/brand";

type Item = { variant: string; name: string; label: string; quantity: number; price_cents: number };
export type Order = {
  id: string; channel: string; status: string; buyer: string; created_at: string;
  customer_id?: string | null; buyer_phone?: string | null; total_cents: number; items: Item[]; confirmed_at: string | null;
};

const statuses: Record<string, string> = {
  requested: "Solicitado", pending: "Aguardando pagamento", paid: "Pago", canceled: "Cancelado",
};

export function Orders({ db, shop, orders, refresh, notify }: {
  db: SupabaseClient; shop: string; orders: Order[];
  refresh: () => Promise<void>; notify: (message: string) => void;
}) {
  const [selected, setSelected] = useState<string>();
  const [search, setSearch] = useState("");
  const [channel, setChannel] = useState("");
  const [confirmation, setConfirmation] = useState<"confirm" | "cancel">();
  const opened = orders.find(order => order.id === selected);
  const filtered = orders.filter(order => (!channel || order.channel === channel) &&
    order.buyer.toLocaleLowerCase("pt-BR").includes(search.trim().toLocaleLowerCase("pt-BR")));
  function status(order: Order) {
    return order.channel==="whatsapp" ? (order.status==="canceled"?"Venda não realizada":order.confirmed_at?"Venda realizada":"Pendente") : statuses[order.status] ?? order.status;
  }
  const [busy, setBusy] = useState<string>();
  async function updateOrder(order: Order, action: "confirm" | "cancel") {
    const canceling = action === "cancel";
    if (busy) return;
    setBusy(order.id);
    try {
      const { error } = await db.rpc(canceling ? "cancel_whatsapp_order" : "confirm_whatsapp_order", { shop, order_id: order.id });
      if (error) return notify(error.message);
      notify(canceling ? "Venda não realizada. Estoque e financeiro atualizados quando necessário." : "Venda realizada. Estoque baixado e faturamento atualizado.");
      await refresh();
    } catch {
      notify(canceling ? "Não foi possível cancelar o pedido." : "Não foi possível confirmar o pedido.");
    } finally {
      setBusy(undefined);
    }
  }

  return <section className="vt-management">
    <header><h2>Pedidos recebidos</h2></header>
    <div className="vt-list">
      <div className="vt-toolbar">
        <label>Buscar comprador<input type="search" value={search} onChange={e => setSearch(e.target.value)} /></label>
        <label>Canal<select value={channel} onChange={e => setChannel(e.target.value)}>
          <option value="">Todos os canais</option><option value="whatsapp">WhatsApp</option><option value="online">Online</option>
        </select></label>
      </div>
      {filtered.length ? <div className="vt-scroll"><table>
        <thead><tr><th scope="col">Comprador</th><th scope="col">Total</th><th scope="col">Status</th><th scope="col">Ação</th></tr></thead>
        <tbody>{filtered.map(order => <tr key={order.id}>
          <th scope="row">{order.buyer}{order.buyer_phone&&<small style={{display:"block",fontWeight:400}}>{order.buyer_phone}</small>}</th><td>{money(order.total_cents)}</td><td>{status(order)}</td>
          <td><button type="button" className="vt-secondary" aria-label={`Ver pedido de ${order.buyer}`} onClick={() => setSelected(order.id)}>Detalhes</button></td>
        </tr>)}</tbody>
      </table></div> : <p>{orders.length ? "Nenhum pedido corresponde aos filtros." : "Nenhum pedido recebido."}</p>}
    </div>
    {opened && <Dialog title={`Pedido de ${opened.buyer}`} busy={!!busy} onClose={() => { setSelected(undefined); setConfirmation(undefined); }}>
      <p>{status(opened)} · {opened.channel === "whatsapp" ? "WhatsApp" : "Online"} · {money(opened.total_cents)}</p>
      <time dateTime={opened.created_at}>{new Date(opened.created_at).toLocaleString("pt-BR")}</time>
      <ul>{opened.items.map(item => <li key={item.variant}>{item.quantity} × {item.name} · {item.label} · {money(item.price_cents)}</li>)}</ul>
      {opened.buyer_phone&&<p>WhatsApp: <a href={"https://wa.me/"+opened.buyer_phone} target="_blank" rel="noopener noreferrer">{opened.buyer_phone}</a></p>}
      {!opened.buyer_phone&&<OrderContact db={db} shop={shop} order={opened.id} contact={opened.customer_id ?? null} onSaved={refresh} />}
      {opened.channel === "whatsapp" && opened.status === "requested" && <footer>
        {confirmation ? <>
          <p>{confirmation === "cancel" ? "Marcar venda não realizada? Se já foi confirmada, os itens voltarão ao estoque e a receita será removida." : "Confirmar venda realizada? O estoque será baixado e o valor entrará no financeiro."}</p>
          <button type="button" className="vt-secondary" disabled={!!busy} onClick={() => setConfirmation(undefined)}>Voltar</button>
          <button type="button" className={confirmation === "cancel" ? "vt-danger" : undefined} disabled={!!busy}
            onClick={async () => { await updateOrder(opened, confirmation); setConfirmation(undefined); }}>Confirmar alteração</button>
        </> : <>
          {!opened.confirmed_at && <button type="button" onClick={() => setConfirmation("confirm")}>Venda realizada</button>}
          <button type="button" className="vt-secondary" onClick={() => setConfirmation("cancel")}>Venda não realizada</button>
        </>}
      </footer>}
    </Dialog>}
  </section>;
}
