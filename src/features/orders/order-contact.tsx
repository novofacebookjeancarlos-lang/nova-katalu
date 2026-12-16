import { Button, Input, Stack, Field } from "../../ui";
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

  return <Stack>
    <p>Contato vinculado: {current?.name ?? (contact ? "Carregando…" : "Nenhum")}</p>
    {contact && <Button type="button" disabled={busy} onClick={() => void save(null)}>Remover vínculo</Button>}
    <form className="pt-workspace-form" onSubmit={event => { event.preventDefault(); void find(); }}>
      <Field label="Buscar contato por nome"><Input type="search" value={query} onChange={event => setQuery(event.target.value)} maxLength={120}/></Field>
      <Button type="submit" disabled={busy}>Buscar</Button>
    </form>
    {matches.map(item => <Button key={item.id} type="button" disabled={busy} onClick={() => void save(item.id)}>
      Vincular {item.name}{item.phone ? ` · ${item.phone}` : ""}
    </Button>)}
    <p role="status">{message}</p>
  </Stack>;
}
