import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";

import { Dialog } from "../../ui/vitrina/dialog";
import { exportCustomers } from "./export-customers";

type Customer = { id: string; name: string; phone: string | null; email: string | null };

export function Customers({ db, shop }: { db: SupabaseClient; shop: string }) {
  const [rows, setRows] = useState<Customer[]>();
  const [editing, setEditing] = useState<Customer>();
  const [formOpen, setFormOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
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
    setBusy(true);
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
    } finally { setBusy(false); }
  }

  async function remove(customer: Customer) {
    if (busy || !window.confirm(`Excluir ${customer.name} da lista de contatos?`)) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const { error } = await db.from("customers").delete().eq("store_id", shop).eq("id", customer.id).select("id").single();
      if (error) { setError("Não foi possível excluir o cliente."); return; }
      if (editing?.id === customer.id) setEditing(undefined);
      setNotice("Cliente excluído da lista de contatos.");
      await load();
    } finally { setBusy(false); }
  }

  async function download() {
    setBusy(true); setError("");
    try { await exportCustomers(db, shop); }
    catch { setError("Não foi possível exportar os contatos."); }
    finally { setBusy(false); }
  }

  return <section className="vt-management" aria-label="Contatos da loja">
    <header><h2>Contatos da loja</h2><div className="vt-actions">
      <button className="vt-secondary" type="button" disabled={busy} onClick={() => void download()}>Exportar CSV</button>
      <button type="button" onClick={() => { setEditing(undefined); setError(""); setFormOpen(true); }}>Novo cliente</button>
    </div></header>
    <p role="status">{notice}</p>
    {!formOpen && error && <p role="alert">{error}</p>}
    <div className="vt-list">
      <form className="vt-toolbar" onSubmit={event => { event.preventDefault(); setFilter(search.trim()); }}>
        <label>Buscar por nome<input type="search" value={search} onChange={event => setSearch(event.target.value)} maxLength={120} /></label>
        <button type="submit" className="vt-secondary">Buscar</button>
      </form>
      {!rows ? <p role="status">Carregando clientes…</p> : !rows.length ? <p>Nenhum cliente encontrado.</p> :
        <div className="vt-scroll"><table><thead><tr><th scope="col">Nome</th><th scope="col">Telefone</th><th scope="col">E-mail</th><th scope="col">Ações</th></tr></thead>
          <tbody>{rows.map(customer => <tr key={customer.id}>
            <th scope="row">{customer.name}</th><td>{customer.phone ?? "—"}</td><td>{customer.email ?? "—"}</td>
            <td><div className="vt-actions">
              <button className="vt-secondary" type="button" disabled={busy} onClick={() => { setEditing(customer); setError(""); setFormOpen(true); }} aria-label={`Editar ${customer.name}`}>Editar</button>
              <button className="vt-secondary" type="button" disabled={busy} onClick={() => void remove(customer)} aria-label={`Excluir ${customer.name}`}>Excluir</button>
            </div></td>
          </tr>)}</tbody></table></div>}
    </div>
    {formOpen && <Dialog title={editing ? "Editar cliente" : "Novo cliente"} busy={busy} onClose={() => setFormOpen(false)}>
      <form onSubmit={save}>
        <label>Nome<input name="name" required maxLength={120} defaultValue={editing?.name} /></label>
        <label>Telefone<input name="phone" type="tel" maxLength={25} defaultValue={editing?.phone ?? ""} /></label>
        <label>E-mail<input name="email" type="email" maxLength={254} defaultValue={editing?.email ?? ""} /></label>
        {error && <p role="alert">{error}</p>}
        <footer><button type="button" className="vt-secondary" disabled={busy} onClick={() => setFormOpen(false)}>Cancelar</button>
          <button disabled={busy}>Salvar cliente</button></footer>
      </form>
    </Dialog>}
  </section>;
}
