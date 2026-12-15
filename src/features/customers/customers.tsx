import {ActionButton,useActionLock} from "../../ui/vitrina/primitives";
import { ActionFeedback } from "../../ui/vitrina/action-feedback";
import { ProductThumbnailLabel } from "../../ui/vitrina/product-thumbnail";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";

import * as Menu from "@radix-ui/react-dropdown-menu";
import { Ellipsis, History, Pencil, Trash2, UsersRound, Search } from "lucide-react";
import { WorkspaceDrawer } from "../../ui/vitrina/workspace-drawer";
import { money } from "../../lib/brand";
import { orderStatus, type Order } from "../orders/order-model";
import "../../ui/vitrina/workspace-list.css";
import { exportCustomers } from "./export-customers";
import "./customers.css";

type Customer = { id: string; name: string; phone: string | null; email: string | null };

export function Customers({ db, shop, orders }: { db: SupabaseClient; shop: string; orders: Order[] }) {
  const [rows, setRows] = useState<Customer[]>();
  const [editing, setEditing] = useState<Customer>();
  const [formOpen, setFormOpen] = useState(false);
  const [history, setHistory] = useState<Customer>();
  const [deletion, setDeletion] = useState<Customer>();
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const lock=useActionLock();
  const [operation,setOperation]=useState<"save"|"delete"|"export">();
  const [exported,setExported]=useState(false);
  const [filter, setFilter] = useState("");
  const [search, setSearch] = useState("");

  const load = useCallback(async () => {
    const request = db.from("customers").select("id,name,phone,email").eq("store_id", shop).order("name").limit(100);
    if (filter) request.ilike("name", "%" + filter.replace(/[\\%_]/g, "\\$&") + "%");
    const { data, error } = await request;
    if (error) { setError("Não foi possível carregar os clientes."); setRows([]); }
    else { setRows(data ?? []); }
  }, [db, shop, filter]);
  useEffect(() => { void load(); }, [load]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    const phone = String(fields.get("phone")).replace(/\D/g, "");
    const values = { name: String(fields.get("name")).trim(), phone: phone || null, email: String(fields.get("email")).trim() || null };
    setError("");
    setNotice("");
    if (!values.name || (phone && !/^[0-9]{10,15}$/.test(phone))) {
      setError("Informe um nome e, se preencher o telefone, use DDD e número.");
      return;
    }
    if(!lock.acquire())return;setOperation("save");setBusy(true);
    try {
      const result = editing
        ? await db.from("customers").update(values).eq("store_id", shop).eq("id", editing.id).select("id").single()
        : await db.from("customers").insert({ ...values, store_id: shop }).select("id").single();
      if (result.error) {
        setError(result.error.code === "23505" ? "Já existe um cliente com esse telefone nesta loja." : "Não foi possível salvar o cliente.");
        return;
      }
      setEditing(undefined);
      setFormOpen(false);
      setNotice("Cliente salvo.");
      await load();
    } finally { lock.release();setBusy(false); }
  }

  async function remove(customer: Customer) {
    if (busy) return;
    if(!lock.acquire())return;setOperation("delete");setBusy(true); setError(""); setNotice("");
    try {
      const { error } = await db.from("customers").delete().eq("store_id", shop).eq("id", customer.id).select("id").single();
      if (error) { setError("Não foi possível excluir o cliente."); return; }
      if (editing?.id === customer.id) setEditing(undefined);
      setDeletion(undefined);
      setNotice("Cliente excluído da lista de contatos.");
      await load();
    } finally { lock.release();setBusy(false); }
  }

  async function download() {
    if(!lock.acquire())return;setOperation("export");setExported(false);setBusy(true); setError("");
    try { await exportCustomers(db, shop);setExported(true); }
    catch { setError("Não foi possível exportar os contatos."); }
    finally { lock.release();setBusy(false); }
  }

  const customerOrders = history ? orders.filter(order => order.customer_id === history.id) : [];
  return <section className="vt-management vt-customers" aria-label="Contatos da loja">
    <header className="vt-management-heading"><div><h2>Contatos da loja</h2><p>Localize clientes, atualize contatos e consulte pedidos vinculados.</p></div><div className="vt-actions">
      <ActionButton variant="secondary" type="button" busy={busy&&operation==="export"} disabled={busy} feedback={{busyLabel:"Exportando…",successLabel:"Exportado",confirmed:exported,errorLabel:"Tentar novamente",failed:operation==="export"&&!!error}} onClick={() => void download()}>Exportar CSV</ActionButton>
      <button type="button" onClick={() => { setEditing(undefined); setError(""); setFormOpen(true); }}>Novo cliente</button>
    </div></header>
    <ActionFeedback kind="success" message={notice}/>
    {!formOpen && !deletion && <ActionFeedback kind="error" message={error}/>}
    <div className="vt-list">
      <form className="vt-toolbar vt-customers-search" role="search" aria-label="Busca de clientes da loja" onSubmit={event => { event.preventDefault(); setFilter(search.trim()); }}>
        <label>Buscar por nome<span className="vt-customers-search-input"><Search size={17} aria-hidden="true"/><input type="search" placeholder="Nome do cliente" value={search} onChange={event => setSearch(event.target.value)} maxLength={120}/></span></label>
        <button type="submit" className="vt-secondary">Buscar</button>{filter&&<button type="button" className="vt-secondary" onClick={()=>{setSearch("");setFilter("");}}>Limpar busca</button>}
      </form>
      {!rows ? <div className="products-skeleton" role="status" aria-label="Carregando clientes">{Array.from({ length: 5 }, (_, index) => <span key={index} aria-hidden="true" />)}</div>
        : !rows.length ? <div className="products-empty"><UsersRound size={22} aria-hidden="true" /><p>Nenhum cliente encontrado.</p></div> :
        <div className="vt-scroll" role="region" aria-label="Tabela de clientes" tabIndex={0}><table className="vt-customers-table"><thead><tr><th scope="col">Nome</th><th scope="col">Telefone</th><th scope="col">E-mail</th><th scope="col" data-table-actions>Ações</th></tr></thead>
          <tbody>{rows.map(customer => <tr key={customer.id}>
            <th scope="row"><span className="vt-contact-identity"><span className="vt-contact-avatar" aria-hidden="true">{customer.name.trim().charAt(0).toLocaleUpperCase("pt-BR")||"?"}</span><strong>{customer.name}</strong></span></th><td><span className="vt-contact-detail">{customer.phone ?? "Não informado"}</span></td><td><span className="vt-contact-detail">{customer.email ?? "Não informado"}</span></td>
            <td data-table-actions><Menu.Root>
              <Menu.Trigger className="vt-secondary vt-entity-action" aria-label={`Gerenciar ${customer.name}`}><Ellipsis size={17} aria-hidden="true" /><span>Gerenciar</span></Menu.Trigger>
              <Menu.Portal><Menu.Content className="products-menu" data-admin-appearance="tailadmin" align="end" sideOffset={6}>
                <Menu.Item onSelect={() => setHistory(customer)}><History size={15} aria-hidden="true" /> Histórico de pedidos</Menu.Item>
                <Menu.Item disabled={busy} onSelect={() => { setEditing(customer); setError(""); setFormOpen(true); }}><Pencil size={15} aria-hidden="true" /> Editar</Menu.Item>
                <Menu.Separator />
                <Menu.Item className="vt-menu-danger" disabled={busy} onSelect={() => { setError(""); setDeletion(customer); }}><Trash2 size={15} aria-hidden="true" /> Excluir</Menu.Item>
              </Menu.Content></Menu.Portal>
            </Menu.Root></td>
          </tr>)}</tbody></table></div>}
    </div>
    {formOpen && <WorkspaceDrawer description="Dados de contato deste cliente." title={editing ? "Editar cliente" : "Novo cliente"} busy={busy} onClose={() => setFormOpen(false)}>
      <form onSubmit={save}>
        <label>Nome<input name="name" required maxLength={120} defaultValue={editing?.name} /></label>
        <label>Telefone<input name="phone" type="tel" maxLength={25} defaultValue={editing?.phone ?? ""} /></label>
        <label>E-mail<input name="email" type="email" maxLength={254} defaultValue={editing?.email ?? ""} /></label>
        <ActionFeedback kind="error" message={error}/>
        <footer><button type="button" className="vt-secondary" disabled={busy} onClick={() => setFormOpen(false)}>Cancelar</button>
          <ActionButton type="submit" busy={busy&&operation==="save"} disabled={busy} feedback={{busyLabel:"Salvando…",errorLabel:"Tentar novamente",failed:!!error}}>Salvar cliente</ActionButton></footer>
      </form>
    </WorkspaceDrawer>}
    {history && <WorkspaceDrawer title="Histórico de pedidos" description={history.name} busy={false} onClose={() => setHistory(undefined)}>
      {customerOrders.length ? <ul className="customer-history">{customerOrders.map(order =>
        <li key={order.id}><div><strong>{order.order_code ? "#" + order.order_code : "Pedido sem código"}</strong>
          <small>{new Date(order.created_at).toLocaleDateString("pt-BR")} · {orderStatus(order)}</small>{order.items.map((item,index)=><div className="product-thumbnail-preview" key={item.variant+index}><ProductThumbnailLabel src={item.photo} size={32}>{item.name}{item.label!=="Padrão"?" · "+item.label:""}</ProductThumbnailLabel></div>)}</div>
          <strong>{money(order.total_cents)}</strong></li>
      )}</ul> : <p>Nenhum pedido vinculado ao contato foi carregado no painel.</p>}
      <footer><button type="button" className="vt-secondary" onClick={() => setHistory(undefined)}>Voltar</button></footer>
    </WorkspaceDrawer>}
    {deletion && <WorkspaceDrawer title="Excluir cliente" description={deletion.name} busy={busy} onClose={() => setDeletion(undefined)}>
      <p>Confirme a exclusão desse contato da lista da loja.</p>
      <ActionFeedback kind="error" message={error}/>
      <footer><button type="button" className="vt-secondary" disabled={busy} onClick={() => setDeletion(undefined)}>Cancelar</button>
        <ActionButton variant="danger" type="button" busy={busy&&operation==="delete"} disabled={busy} feedback={{busyLabel:"Excluindo…",errorLabel:"Tentar novamente",failed:!!error}} onClick={() => void remove(deletion)}>Excluir contato</ActionButton></footer>
    </WorkspaceDrawer>}
  </section>;
}
