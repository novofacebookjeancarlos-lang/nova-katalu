import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";

type Contact = { id: string; name: string; phone: string | null };

export function OrderContact({ db, shop, order, contact, onSaved }: {
  db: SupabaseClient; shop: string; order: string; contact: string | null;
  onSaved: () => Promise<void>;
}) {
  const [current, setCurrent] = useState<Contact | null>();
  const [matches, setMatches] = useState<Contact[]>([]);
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!contact) { setCurrent(null); return; }
    let active = true;
    void db.from("customers").select("id,name,phone").eq("store_id", shop).eq("id", contact).maybeSingle()
      .then(({ data, error }) => { if (active) { setCurrent(data); if (error) setMessage("Não foi possível carregar o contato."); } });
    return () => { active = false; };
  }, [db, shop, contact]);

  async function find() {
    setMessage("");
    if (!query.trim()) { setMatches([]); return; }
    setBusy(true);
    try {
      const term = query.trim().replace(/[\\%_]/g, "\\$&");
      const { data, error } = await db.from("customers").select("id,name,phone").eq("store_id", shop)
        .ilike("name", "%" + term + "%").order("name").limit(20);
      setMatches(data ?? []);
      if (error || !data?.length) setMessage(error ? "Não foi possível buscar contatos." : "Nenhum contato encontrado.");
    } finally { setBusy(false); }
  }

  async function save(id: string | null) {
    setBusy(true); setMessage("");
    try {
      const { error } = await db.from("orders").update({ customer_id: id })
        .eq("store_id", shop).eq("id", order).select("id").single();
      if (error) { setMessage("Não foi possível atualizar o vínculo."); return; }
      setMatches([]);
      await onSaved();
      setMessage(id ? "Contato vinculado." : "Vínculo removido.");
    } finally { setBusy(false); }
  }

  return <div>
    <p>Contato vinculado: {current?.name ?? (contact ? "Carregando…" : "Nenhum")}</p>
    {contact && <button type="button" disabled={busy} onClick={() => void save(null)}>Remover vínculo</button>}
    <form className="row" onSubmit={event => { event.preventDefault(); void find(); }}>
      <label>Buscar contato por nome <input type="search" value={query} onChange={event => setQuery(event.target.value)} maxLength={120} /></label>
      <button disabled={busy}>Buscar</button>
    </form>
    {matches.map(item => <button key={item.id} type="button" disabled={busy} onClick={() => void save(item.id)}>
      Vincular {item.name}{item.phone ? ` · ${item.phone}` : ""}
    </button>)}
    <p role="status">{message}</p>
  </div>;
}
