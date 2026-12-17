import {useActionLock} from "../../lib/action-lock";
import {ActionFeedback} from "../../ui/primitives/surface";
import {useActionNotification as useFeedbackNotification} from "../../lib/action-feedback-state";
import { ResilientImage } from "../storefront/shared/resilient-image";
import { UiIsland, Button, Card, DataList, Field, Input, PageHeader, State, Dialog, Stack, Skeleton } from "../../ui";
import { EntityIdentity, WorkspaceActions, WorkspaceForm, ActionMenu } from "../../ui/patterns/layout";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";

import { History, Pencil, Trash2, Package } from "lucide-react";
import { money } from "../../lib/brand";
import { orderStatus, type Order } from "../orders/order-model";
import { exportCustomers } from "./export-customers";

type Customer = { id: string; name: string; phone: string | null; email: string | null };

export function Customers({ db, shop, orders }: { db: SupabaseClient; shop: string; orders: Order[] }) {
  const feedbackNotify=useFeedbackNotification();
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
  return <UiIsland><Stack>
    <PageHeader title="Clientes" description="Localize clientes, atualize contatos e consulte pedidos vinculados." action={<WorkspaceActions><Button busy={busy&&operation==="export"} disabled={busy} onClick={()=>void download()}>{exported?"Exportado":"Exportar CSV"}</Button><Button variant="primary" onClick={()=>{setEditing(undefined);setError("");setFormOpen(true);}}>Novo cliente</Button></WorkspaceActions>}/>
    <ActionFeedback notify={feedbackNotify} kind="success" className="ui-muted" message={notice}/>
    {!formOpen&&!deletion&&<ActionFeedback notify={feedbackNotify} kind="error" className="ui-field-error" message={error}/>}
    <Card><WorkspaceForm role="search" aria-label="Busca de clientes da loja" onSubmit={event=>{event.preventDefault();setFilter(search.trim());}}><Field label="Buscar por nome"><Input type="search" placeholder="Nome do cliente" value={search} onChange={event=>setSearch(event.target.value)} maxLength={120}/></Field><WorkspaceActions><Button type="submit">Buscar</Button>{filter&&<Button onClick={()=>{setSearch("");setFilter("");}}>Limpar busca</Button>}</WorkspaceActions></WorkspaceForm>
      {!rows?<Skeleton label="Carregando clientes"/>:!rows.length?<State kind="empty" title="Nenhum cliente encontrado." description="Cadastre um contato ou ajuste a busca."/>:<div role="region" aria-label="Tabela de clientes"><DataList caption="Clientes da loja" rows={rows} rowKey={customer=>customer.id} columns={[
        {key:"name",label:"Nome",render:customer=><EntityIdentity image={customer.name.trim().charAt(0).toLocaleUpperCase("pt-BR")||"?"}>{customer.name}</EntityIdentity>},
        {key:"phone",label:"Telefone",render:customer=>customer.phone??"Não informado"},
        {key:"email",label:"E-mail",render:customer=>customer.email??"Não informado"},
        {key:"actions",label:"Ações",render:customer=><ActionMenu label={"Gerenciar "+customer.name}><Button onClick={()=>setHistory(customer)}><History aria-hidden="true"/>Histórico de pedidos</Button><Button disabled={busy} onClick={()=>{setEditing(customer);setError("");setFormOpen(true);}}><Pencil aria-hidden="true"/>Editar</Button><Button variant="danger" disabled={busy} onClick={()=>{setError("");setDeletion(customer);}}><Trash2 aria-hidden="true"/>Excluir</Button></ActionMenu>}
      ]}/></div>}
    </Card>
    {formOpen&&<Dialog open title={editing?"Editar cliente":"Novo cliente"} description="Dados de contato deste cliente." busy={busy} onClose={()=>setFormOpen(false)}><WorkspaceForm onSubmit={save}>
      <Field label="Nome"><Input name="name" required maxLength={120} defaultValue={editing?.name}/></Field>
      <Field label="Telefone"><Input name="phone" type="tel" maxLength={25} defaultValue={editing?.phone??""}/></Field>
      <Field label="E-mail"><Input name="email" type="email" maxLength={254} defaultValue={editing?.email??""}/></Field>
      <ActionFeedback notify={feedbackNotify} kind="error" className="ui-field-error" message={error}/><WorkspaceActions><Button disabled={busy} onClick={()=>setFormOpen(false)}>Cancelar</Button><Button type="submit" variant="primary" busy={busy&&operation==="save"} disabled={busy}>{busy?"Salvando…":"Salvar cliente"}</Button></WorkspaceActions>
    </WorkspaceForm></Dialog>}
    {history&&<Dialog open title="Histórico de pedidos" description={history.name} onClose={()=>setHistory(undefined)}>
      {customerOrders.length?<Stack>{customerOrders.map(order=><Card key={order.id} title={order.order_code?"#"+order.order_code:"Pedido sem código"} description={new Date(order.created_at).toLocaleDateString("pt-BR")+" · "+orderStatus(order)}>
        {order.items.map((item,index)=><EntityIdentity key={item.variant+index} image={<ResilientImage sources={item.photo?[item.photo]:[]} alt="" loading="lazy" className="pt-entity-image" fallback={<Package aria-hidden="true"/>}/>}>{item.name}{item.label!=="Padrão"?" · "+item.label:""}</EntityIdentity>)}<strong>{money(order.total_cents)}</strong>
      </Card>)}</Stack>:<p>Nenhum pedido vinculado ao contato foi carregado no painel.</p>}<Button onClick={()=>setHistory(undefined)}>Voltar</Button>
    </Dialog>}
    {deletion&&<Dialog open title="Excluir cliente" description={deletion.name} busy={busy} onClose={()=>setDeletion(undefined)}><p>Confirme a exclusão desse contato da lista da loja.</p><ActionFeedback notify={feedbackNotify} kind="error" className="ui-field-error" message={error}/><WorkspaceActions><Button disabled={busy} onClick={()=>setDeletion(undefined)}>Cancelar</Button><Button variant="danger" busy={busy&&operation==="delete"} disabled={busy} onClick={()=>void remove(deletion)}>{busy?"Excluindo…":"Excluir contato"}</Button></WorkspaceActions></Dialog>}
  </Stack></UiIsland>;
}
