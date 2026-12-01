import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ExternalLink, Store } from "lucide-react";
import { Workspace, type Section } from "./merchant/navigation";
import { ShopEditor, type Shop } from "./merchant/shop-editor";

type Subscription = { store_id: string; status: string; paid_until: string | null };
export function Merchant({ db, user, section, newProduct }: { db: SupabaseClient; user: string; section: Section; newProduct: boolean }) {
  const [loading, setLoading] = useState(true);
  const [stores, setStores] = useState<Shop[]>([]);
  const [chosen, setChosen] = useState("");
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [admin, setAdmin] = useState(false);
  const [message, setMessage] = useState("");
  const load = useCallback(async () => {
    const [shopList, billing, role] = await Promise.all([db.from("stores").select("id,slug,draft,onboarding_step,suspended_at,sales_mode").eq("owner_id", user).order("slug"), db.from("subscriptions").select("store_id,status,paid_until"), db.rpc("is_platform_admin")]);
    setStores(shopList.data ?? []); setSubscriptions(billing.data ?? []); setAdmin(role.data === true);
    if (shopList.error ?? billing.error) setMessage((shopList.error ?? billing.error)?.message ?? "");
    setLoading(false);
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
  const active = subscription?.status === "active" && !store?.suspended_at &&
    (subscription.paid_until ?? "") > new Intl.DateTimeFormat("fr-CA", { timeZone: "America/Sao_Paulo", dateStyle: "short" }).format(new Date());
  const ready = active && store?.onboarding_step === 7;
  const currentSection = ready ? section : "visao-geral";

  return <Workspace section={currentSection} ready={ready} onboardingStep={active && store ? store.onboarding_step : undefined} admin={admin} signOut={() => void db.auth.signOut()}>
    <header className="kat-topbar merchant-topbar">
      <div className="merchant-identity">
        <span className="merchant-store-avatar"><Store aria-hidden="true" /></span>
        <div><small>Loja selecionada</small><strong>{store?.draft?.name || store?.slug || "Minha loja"}</strong></div>
      </div>
      <div className="row">
        {stores.length > 1 && <select aria-label="Trocar loja" value={store?.id} onChange={event => setChosen(event.target.value)}>
          {stores.map(item => <option key={item.id} value={item.id}>{item.draft?.name || item.slug}</option>)}
        </select>}
        {ready && <a className="kat-outline" href={`/loja/${store.slug}`}><ExternalLink size={16} aria-hidden="true" /> Abrir vitrine</a>}
      </div>
    </header>
    <div className="kat-content-inner merchant-content-inner">
      {loading ? <p role="status">Carregando lojas…</p> : <>
        {active && store ? <ShopEditor key={store.id} db={db} store={store} section={currentSection} newProduct={newProduct} onSaved={(draft, onboarding_step) => {
          setStores(current => current.map(item => item.id === store.id ? { ...item, draft, onboarding_step } : item));
        }} /> :
          <section className="card">
            <h1>{store ? "Acesso à loja" : "Crie sua primeira loja"}</h1>
            {store && <><p>{store.suspended_at ? "Esta loja está suspensa." : "A assinatura precisa estar ativa para acessar a loja."}</p>
              <div className="row"><a className="button" href="/checkout">Ver assinatura</a>
                <button className="kat-outline" onClick={() => void load()}>Atualizar situação</button></div></>}
            {!store && <form onSubmit={create}>
              <label>Endereço da nova loja <input name="slug" required pattern="[a-z0-9][a-z0-9-]{1,62}[a-z0-9]" placeholder="minha-loja" /></label>
              <button>Criar espaço da loja</button>
            </form>}
          </section>}
        {store && <details className="merchant-store-tools"><summary>Adicionar outra loja</summary>
          <form onSubmit={create}>
            <label>Endereço da nova loja <input name="slug" required pattern="[a-z0-9][a-z0-9-]{1,62}[a-z0-9]" placeholder="minha-loja" /></label>
            <button>Criar espaço da loja</button>
          </form>
        </details>}
      </>}
      <p className="merchant-feedback" role="status">{message}</p>
    </div>
  </Workspace>;
}
