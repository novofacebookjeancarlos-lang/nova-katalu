import { useActionNotification } from "../../ui/vitrina/action-feedback";
import { userErrorMessage } from "../../lib/user-errors";
import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ArrowUpDown, CheckCircle2, Clock3, Search, ShoppingBag, XCircle } from "lucide-react";
import { createColumnHelper, flexRender, getCoreRowModel, getPaginationRowModel, getSortedRowModel, useReactTable, type SortingState } from "@tanstack/react-table";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AnimatedBackground } from "../../ui/vitrina/motion/animated-background";
import { money } from "../../lib/brand";
import { OrderDetails, OrderStatus } from "./order-details";
import { OrderDrawer } from "./order-drawer";
import { orderStatus, orderTone, type Order, type OrderAction } from "./order-model";
import { ProductThumbnail } from "../../ui/vitrina/product-thumbnail";
import { EmptyMessage } from "../../ui/vitrina/primitives";
import "./merchant-orders.css";

export type { Order } from "./order-model";

const column = createColumnHelper<Order>();
const filters = [
  { id: "", title: "Todos os pedidos", icon: ShoppingBag },
  { id: "pending", title: "Pendentes", icon: Clock3 },
  { id: "complete", title: "Realizados", icon: CheckCircle2 },
  { id: "canceled", title: "Cancelados", icon: XCircle },
] as const;

const date = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", year: "numeric" });

export function Orders({ db, shop, orders, loading, refresh, notify }: {
  db: SupabaseClient; shop: string; orders: Order[]; loading: boolean; refresh: () => Promise<void>; notify: (message: string) => void;
}) {
  const toast=useActionNotification();
  const [selected, setSelected] = useState<{ order: Order; opener: HTMLElement }>();
  const [closing, setClosing] = useState(false);
  const [search, setSearch] = useState("");
  const [channel, setChannel] = useState("");
  const [filter, setFilter] = useState("");
  const [sorting, setSorting] = useState<SortingState>([{ id: "created_at", desc: true }]);
  const [action, setAction] = useState<OrderAction>();
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState<OrderAction>();
  const [error, setError] = useState("");

  const active = selected && (orders.find(order => order.id === selected.order.id) ?? selected.order);
  const matching = useMemo(() => {
    const query = search.trim().toLocaleLowerCase("pt-BR");
    return orders.filter(order => (!channel || order.channel === channel) &&
      (!query || [order.buyer, order.buyer_phone, order.order_code, order.order_code ? "#" + order.order_code : ""]
        .some(value => value?.toLocaleLowerCase("pt-BR").includes(query))));
  }, [orders, channel, search]);
  const visible = useMemo(() => filter ? matching.filter(order => orderTone(order) === filter) : matching, [matching, filter]);
  const columns = useMemo(() => [
    column.accessor("created_at", {
      header: "Pedido", cell: ({ row }) => <><strong>{row.original.order_code ? "#" + row.original.order_code : "Sem código"}</strong><small>{date.format(new Date(row.original.created_at))}</small></>,
    }),
    column.accessor("buyer", {
      header: "Cliente", cell: ({ row }) => <span className="order-buyer-identity"><ProductThumbnail src={row.original.items?.find(item=>item.photo)?.photo} size={38}/><span><strong>{row.original.buyer}</strong><small className="order-phone">{row.original.buyer_phone || "Telefone não informado"}</small><small className="order-mobile-code">{row.original.order_code ? "#" + row.original.order_code : date.format(new Date(row.original.created_at))}</small></span></span>,
    }),
    column.accessor("channel", { header: "Canal", cell: ({ getValue }) => getValue() === "whatsapp" ? "WhatsApp" : "Online" }),
    column.accessor("total_cents", { header: "Total", cell: ({ getValue }) => money(getValue()) }),
    column.accessor(orderStatus, { id: "status", header: "Status", cell: ({ row }) => <OrderStatus order={row.original} /> }),
    column.display({
      id: "details", header: "Ação", cell: ({ row }) => <button type="button" className="order-open"
        aria-label={"Ver pedido de " + row.original.buyer}
        onClick={event => setSelected({ order: row.original, opener: event.currentTarget })}><span>Ver pedido</span> <ArrowRight size={15} aria-hidden="true" /></button>,
    }),
  ], []);
  const table = useReactTable({
    data: visible, columns, getRowId: row => row.id,
    state: { sorting }, onSortingChange: setSorting, initialState: { pagination: { pageSize: 12 } },
    getCoreRowModel: getCoreRowModel(), getSortedRowModel: getSortedRowModel(), getPaginationRowModel: getPaginationRowModel(),
  });
  const page = table.getState().pagination.pageIndex + 1;

  function resetDrawer() {
    setSelected(undefined);
    setAction(undefined);
    setReceipt(undefined);
    setError("");
    setClosing(false);
  }
  function choose(next?: OrderAction) {
    setAction(next);
    setError("");
  }
  useEffect(() => {
    if (!receipt || busy || error) return;
    const timeout = window.setTimeout(() => setClosing(true), 3600);
    return () => window.clearTimeout(timeout);
  }, [busy, receipt, error]);
  async function commit(next: OrderAction) {
    if (!active || busy || receipt) return;
    setBusy(true);
    setError("");
    try {
      const procedure = next === "cancel" ? "cancel_whatsapp_order" : "confirm_whatsapp_order";
      const { error: responseError } = await db.rpc(procedure, { shop, order_id: active.id });
      if (responseError) {
        const message=userErrorMessage(responseError, "Não foi possível atualizar o pedido. Reabra os detalhes e confira a situação antes de tentar novamente.");setError(message);toast("error",message);
        return;
      }
      setReceipt(next);
      setAction(undefined);
      notify(next === "confirm" ? "Venda realizada. Estoque e faturamento atualizados."
        : "Venda não realizada. Estoque e faturamento atualizados quando necessário.");
      try {
        await refresh();
      } catch {
        setError("A alteração foi salva. Atualize a página para sincronizar a lista.");toast("info","A alteração foi salva. Atualize a página para sincronizar a lista.");
      }
    } catch {
      setError("Não foi possível verificar a atualização. Confira a lista antes de tentar novamente.");toast("error","Não foi possível verificar a atualização. Confira a lista antes de tentar novamente.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="orders-workspace" aria-label="Lista e filtros de pedidos">
    <div className="orders-card">
      <div className="orders-filters vitrina-segments" role="group" aria-label="Filtrar por status">
      <AnimatedBackground activeId={filter}>{filters.map(({ id, title, icon: Icon }) => <button key={id} data-id={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}>
        <Icon size={18} aria-hidden="true" /><span>{title}</span>
        <strong>{loading ? "—" : id ? matching.filter(order => orderTone(order) === id).length : matching.length}</strong>
      </button>)}</AnimatedBackground>
      </div>
      <div className="orders-tools">
        <label htmlFor="order-search">Buscar pedido<span><Search size={17} aria-hidden="true" /><input id="order-search" type="search" placeholder="Nome, telefone ou código" value={search} onChange={event => setSearch(event.target.value)} /></span></label>
        <label>Canal<select value={channel} onChange={event => setChannel(event.target.value)}><option value="">Todos os canais</option><option value="whatsapp">WhatsApp</option><option value="online">Online</option></select></label>
      </div>
      {loading ? <div className="orders-skeleton" role="status" aria-label="Carregando pedidos">
        {Array.from({ length: 5 }, (_, index) => <span key={index} aria-hidden="true" />)}
      </div> : visible.length ? <>
        <div className="orders-table-scroll" role="region" aria-label="Lista de pedidos" tabIndex={0}>
          <table>
            <thead>{table.getHeaderGroups().map(group => <tr key={group.id}>{group.headers.map(header => {
              const sort = header.column.getIsSorted();
              const SortIcon = sort === "asc" ? ArrowUp : sort === "desc" ? ArrowDown : ArrowUpDown;
              return <th key={header.id} data-column={header.id} data-table-actions={header.id==="details"?"":undefined} scope="col" aria-sort={sort === "asc" ? "ascending" : sort === "desc" ? "descending" : undefined}>
                {header.column.getCanSort() ? <button type="button" onClick={header.column.getToggleSortingHandler()}>
                  {flexRender(header.column.columnDef.header, header.getContext())} <SortIcon size={14} aria-hidden="true" />
                </button> : flexRender(header.column.columnDef.header, header.getContext())}
              </th>;
            })}</tr>)}</thead>
            <tbody>{table.getRowModel().rows.map(row => <tr key={row.id}>{row.getVisibleCells().map(cell => {
              const content = flexRender(cell.column.columnDef.cell, cell.getContext());
              return cell.column.id === "buyer" ? <th key={cell.id} scope="row">{content}</th> : <td key={cell.id} data-column={cell.column.id} data-table-actions={cell.column.id==="details"?"":undefined}>{content}</td>;
            })}</tr>)}</tbody>
          </table>
        </div>
        <footer className="orders-pagination">
          <span>Página {page} de {table.getPageCount()} · {visible.length} {visible.length === 1 ? "pedido" : "pedidos"}</span>
          <div>
            <button type="button" className="order-icon-button" disabled={!table.getCanPreviousPage()} aria-label="Página anterior" onClick={() => table.previousPage()}><ArrowLeft aria-hidden="true" size={16} /></button>
            <button type="button" className="order-icon-button" disabled={!table.getCanNextPage()} aria-label="Próxima página" onClick={() => table.nextPage()}><ArrowRight aria-hidden="true" size={16} /></button>
          </div>
        </footer>
      </> : <EmptyMessage className="orders-empty" icon={<ShoppingBag aria-hidden="true" size={28} />}
        title={orders.length ? "Nenhum pedido corresponde aos filtros." : "Nenhum pedido recebido."}
        action={orders.length > 0 && <button type="button" className="order-secondary" onClick={() => { setSearch(""); setChannel(""); setFilter(""); }}>Limpar filtros</button>} />}
    </div>
    {active && selected && <OrderDrawer open={!closing} locked={busy || closing} opener={selected.opener}
      title={active.order_code ? "Pedido #" + active.order_code : "Detalhes do pedido"} subtitle="Resumo e andamento do pedido"
      onDismiss={() => { if (!busy) setClosing(true); }} onExited={resetDrawer}>
      <OrderDetails db={db} shop={shop} order={active} refresh={refresh} action={action} result={receipt}
        error={error} busy={busy} onChoose={choose} onCommit={next => void commit(next)} onClose={() => { if (!busy) setClosing(true); }} />
    </OrderDrawer>}
  </section>;
}
