import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";

import { exportCustomers } from "./export-customers";

type Customer = { id: string; name: string; phone: string | null; email: string | null };

export function Customers({ db, shop }: { db: SupabaseClient; shop: string }) {
  const [rows, setRows] = useState<Customer[]>();
  const [editing, setEditing] = useState<Customer>();
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [formVersion, setFormVersion] = useState(0);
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
      setFormVersion(version => version + 1);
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

  return <div className="vr-module vr-customers">
    <header className="merchant-heading vr-module-heading">
      <div><h1>Clientes</h1><p>Organize seus contatos e acompanhe os clientes da sua loja.</p></div>
      <button type="button" className="kat-outline" disabled={busy} onClick={() => void download()}>Exportar contatos em CSV</button>
    </header>
    <section className="card vr-module-card">
      <h2>{editing ? "Editar cliente" : "Adicionar cliente"}</h2>
      <p className="vr-module-subtitle">Preencha as informações para manter seu cadastro atualizado.</p>
      <form key={editing?.id ?? formVersion} onSubmit={save} className="form-grid">
        <label>Nome<input name="name" required maxLength={120} defaultValue={editing?.name} /></label>
        <label>Telefone<input name="phone" type="tel" maxLength={25} defaultValue={editing?.phone ?? ""} /></label>
        <label>E-mail<input name="email" type="email" maxLength={254} defaultValue={editing?.email ?? ""} /></label>
        <div className="row vr-module-actions"><button disabled={busy}>{busy ? "Salvando…" : editing ? "Salvar alterações" : "Salvar cliente"}</button>
          {editing && <button className="vr-quiet-button" type="button" disabled={busy} onClick={() => setEditing(undefined)}>Cancelar edição</button>}</div>
      </form>
      {error && <p role="alert" className="vr-inline-error">{error}</p>}
      {notice && <p role="status" className="vr-inline-success">{notice}</p>}
    </section>
    <section className="card vr-module-card">
      <div className="vr-section-heading">
        <div><h2>Contatos da loja</h2><p>Gerencie os clientes cadastrados.</p></div>
        <span>{rows?.length ?? 0} contatos exibidos</span>
      </div>
      <form className="row vr-search-form" onSubmit={event => { event.preventDefault(); setFilter(search.trim()); }}>
        <label>Buscar por nome<input type="search" value={search} onChange={event => setSearch(event.target.value)} maxLength={120} placeholder="Digite um nome" /></label>
        <button>Buscar</button>
      </form>
      {!rows ? <p role="status">Carregando clientes…</p> : !rows.length ? <p className="vr-empty-state">Nenhum cliente encontrado.</p> :
        <div className="merchant-table-wrap" tabIndex={0} role="region" aria-label="Clientes cadastrados">
          <table className="merchant-table vr-customer-table">
            <thead><tr><th scope="col">Nome</th><th scope="col">Telefone</th><th scope="col">E-mail</th><th scope="col">Ações</th></tr></thead>
            <tbody>{rows.map(customer => <tr key={customer.id}>
              <td><strong>{customer.name}</strong></td><td>{customer.phone || "—"}</td><td>{customer.email || "—"}</td>
              <td className="vr-table-actions">
                <button className="vr-quiet-button" type="button" disabled={busy} onClick={() => setEditing(customer)} aria-label={`Editar ${customer.name}`}>Editar</button>
                <button className="vr-danger-button" type="button" disabled={busy} onClick={() => void remove(customer)} aria-label={`Excluir ${customer.name}`}>Excluir</button>
              </td>
            </tr>)}</tbody>
          </table>
        </div>}
    </section>
  </div>;
}
