import { useActionNotification } from "../../ui/vitrina/action-feedback";
import {useActionLock} from "../../ui/vitrina/primitives";
import { userErrorMessage } from "../../lib/user-errors";
import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ArrowUpDown, CheckCircle2, Clock3, Search, ShoppingBag, XCircle } from "lucide-react";
import { createColumnHelper, flexRender, getCoreRowModel, getPaginationRowModel, getSortedRowModel, useReactTable, type Row, type SortingState } from "@tanstack/react-table";
import type { SupabaseClient } from "@supabase/supabase-js";
import { UiIsland, Button, Card, Field, Input, Select, Stack, Skeleton, State, DataList, PageHeader } from "../../ui";
import { EntityIdentity, WorkspaceActions } from "../../ui/patterns/layout";
import { ResilientImage } from "../storefront/shared/resilient-image";
import { money } from "../../lib/brand";
import { OrderDetails, OrderStatus } from "./order-details";
import { OrderDrawer } from "./order-drawer";
import { orderStatus, orderTone, type Order, type OrderAction } from "./order-model";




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
  const mutationLock=useActionLock();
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
      header: "Pedido", cell: ({ row }) => <span className="pt-entity-copy"><strong>{row.original.order_code ? "#" + row.original.order_code : "Sem código"}</strong><small className="ui-muted">{date.format(new Date(row.original.created_at))}</small></span>,
    }),
    column.accessor("buyer", {
      header: "Cliente", cell: ({ row }) => <EntityIdentity image={<ResilientImage sources={row.original.items.flatMap(item=>item.photo?[item.photo]:[])} alt="" fallback={<ShoppingBag size={18} aria-hidden="true"/>} className="pt-entity-image"/>} description={row.original.buyer_phone||"Telefone não informado"}>{row.original.buyer}</EntityIdentity>,
    }),
    column.accessor("channel", { header: "Canal", cell: ({ getValue }) => getValue() === "whatsapp" ? "WhatsApp" : "Online" }),
    column.accessor("total_cents", { header: "Total", cell: ({ getValue }) => money(getValue()) }),
    column.accessor(orderStatus, { id: "status", header: "Status", cell: ({ row }) => <OrderStatus order={row.original} /> }),
    column.display({
      id: "details", header: "Ação", cell: ({ row }) => <Button type="button"
        aria-label={"Ver pedido de " + row.original.buyer}
        onClick={event => setSelected({ order: row.original, opener: event.currentTarget })}><span>Ver pedido</span> <ArrowRight size={15} aria-hidden="true" /></Button>,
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
    if (!active || busy || receipt || !mutationLock.acquire()) return;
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
      mutationLock.release();setBusy(false);
    }
  }

  return <UiIsland><Stack><PageHeader title="Pedidos" description="Acompanhe solicitações e vendas realizadas."/><Card>
    <WorkspaceActions><div className="pt-workspace-actions" role="group" aria-label="Filtrar por status">{filters.map(({id,title,icon:Icon})=><Button key={id} variant={filter===id?"primary":"secondary"} aria-pressed={filter===id} onClick={()=>setFilter(id)}><Icon size={18} aria-hidden="true"/>{title} <strong>{loading?"—":id?matching.filter(order=>orderTone(order)===id).length:matching.length}</strong></Button>)}</div></WorkspaceActions>
    <div className="pt-form-grid"><Field label="Buscar pedido"><Input id="order-search" type="search" placeholder="Nome, telefone ou código" value={search} onChange={event=>setSearch(event.target.value)}/></Field><Field label="Canal"><Select value={channel} onChange={event=>setChannel(event.target.value)}><option value="">Todos os canais</option><option value="whatsapp">WhatsApp</option><option value="online">Online</option></Select></Field>
    <Field label="Ordenar por"><Select value={sorting[0]?`${sorting[0].id}:${sorting[0].desc?"desc":"asc"}`:"created_at:desc"} onChange={event=>{const [id,direction]=event.target.value.split(":");setSorting([{id,desc:direction==="desc"}]);}}>{table.getAllLeafColumns().filter(column=>column.getCanSort()).flatMap(column=>[<option key={column.id+":asc"} value={column.id+":asc"}>{String(column.columnDef.header)} — crescente</option>,<option key={column.id+":desc"} value={column.id+":desc"}>{String(column.columnDef.header)} — decrescente</option>])}</Select></Field></div>
    {loading?<Skeleton label="Carregando pedidos"/>:visible.length?<><DataList<Row<Order>> caption="Lista de pedidos" rows={table.getRowModel().rows} rowKey={row=>row.id} columns={table.getAllLeafColumns().map(column=>({key:column.id,label:String(column.columnDef.header),render:row=>{const cell=row.getVisibleCells().find(cell=>cell.column.id===column.id);return cell?flexRender(cell.column.columnDef.cell,cell.getContext()):null;}}))}/>
    <WorkspaceActions><span>Página {page} de {table.getPageCount()} · {visible.length} {visible.length===1?"pedido":"pedidos"}</span><Button disabled={!table.getCanPreviousPage()} aria-label="Página anterior" onClick={()=>table.previousPage()}><ArrowLeft size={16} aria-hidden="true"/></Button><Button disabled={!table.getCanNextPage()} aria-label="Próxima página" onClick={()=>table.nextPage()}><ArrowRight size={16} aria-hidden="true"/></Button></WorkspaceActions></>:<State kind="empty" title={orders.length?"Nenhum pedido corresponde aos filtros.":"Nenhum pedido recebido."} description="Os pedidos disponíveis aparecem nesta lista." action={orders.length>0&&<Button onClick={()=>{setSearch("");setChannel("");setFilter("");}}>Limpar filtros</Button>}/>}
    </Card>
    {active && selected && <OrderDrawer open={!closing} locked={busy || closing} opener={selected.opener}
      title={active.order_code ? "Pedido #" + active.order_code : "Detalhes do pedido"} subtitle="Resumo e andamento do pedido"
      onDismiss={() => { if (!busy) setClosing(true); }} onExited={resetDrawer}>
      <OrderDetails db={db} shop={shop} order={active} refresh={refresh} action={action} result={receipt}
        error={error} busy={busy} onChoose={choose} onCommit={next => void commit(next)} onClose={() => { if (!busy) setClosing(true); }} />
    </OrderDrawer>}
  </Stack></UiIsland>;
}
