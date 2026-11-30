import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ShopEditor, type Shop } from "./merchant/shop-editor";

type Subscription = { store_id: string; status: string; paid_until: string | null };
export function Merchant({ db, user }: { db: SupabaseClient; user: string }) {
  const [stores, setStores] = useState<Shop[]>([]);
  const [chosen, setChosen] = useState("");
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [admin, setAdmin] = useState(false);
  const [message, setMessage] = useState("");
  const load = useCallback(async () => {
    const [shopList, billing, role] = await Promise.all([db.from("stores").select("id,slug,draft,onboarding_step,suspended_at").eq("owner_id", user).order("slug"), db.from("subscriptions").select("store_id,status,paid_until"), db.rpc("is_platform_admin")]);
    setStores(shopList.data ?? []); setSubscriptions(billing.data ?? []); setAdmin(role.data === true);
    if (shopList.error) setMessage(shopList.error.message);
  }, [db, user]);
  useEffect(() => { void load(); }, [load]);
  const store = stores.find(item => item.id === chosen) ?? stores[0];
  const subscription = subscriptions.find(item => item.store_id === store?.id);
  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const slug = String(new FormData(e.currentTarget).get("slug"));
    const { data, error } = await db.from("stores").insert({ owner_id: user, slug }).select("id").single();
    if (error) setMessage(error.message);
    else { setChosen(data.id); await load(); }
  }
  return <>
    <details className="card" open={!store || undefined}><summary>Nova loja</summary><form onSubmit={create}><label>Endereço da nova loja <input name="slug" required pattern="[a-z0-9][a-z0-9-]{1,62}[a-z0-9]" placeholder="minha-loja" /></label><button>Criar espaço da loja</button></form></details>
    {store && <><section className="card merchant-store"><label>Loja <select value={store.id} onChange={e => setChosen(e.target.value)}>{stores.map(s => <option key={s.id} value={s.id}>{s.slug}</option>)}</select></label>
      <p>Assinatura: {subscription?.status ?? "aguardando confirmação"}</p>
      <button onClick={() => void load()}>Atualizar situação</button></section>
      {subscription?.status === "active" && !store.suspended_at && (subscription.paid_until ?? "") > new Intl.DateTimeFormat("fr-CA",{timeZone:"America/Sao_Paulo",dateStyle:"short"}).format(new Date()) ? <ShopEditor key={store.id} db={db} store={store} /> : <p><a href="/checkout">Contratar assinatura</a></p>}
    </>}
    {admin && <p><a href="/control">Abrir Control</a></p>}
    <p role="status">{message}</p>
  </>;
}

