import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { defaultTheme, layouts, type Catalog, type Product, type Theme } from "../lib/catalog";
import { Storefront } from "./storefront";

type Shop = { id: string; slug: string; draft: Partial<Theme>; onboarding_step: number };
type Subscription = { store_id: string; status: string; paid_until: string | null };
type Order = { id: string; channel: string; status: string; buyer: string };
type Category = { id: string; name: string };

export function Merchant({ db, user }: { db: SupabaseClient; user: string }) {
  const [stores, setStores] = useState<Shop[]>([]);
  const [chosen, setChosen] = useState("");
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [admin, setAdmin] = useState(false);
  const [message, setMessage] = useState("");
  const load = useCallback(async () => {
    const [shopList, billing, role] = await Promise.all([db.from("stores").select("id,slug,draft,onboarding_step").order("slug"), db.from("subscriptions").select("store_id,status,paid_until"), db.rpc("is_platform_admin")]);
    setStores(shopList.data ?? []); setSubscriptions(billing.data ?? []); setAdmin(role.data === true);
    if (shopList.error) setMessage(shopList.error.message);
  }, [db]);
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
    <form className="card" onSubmit={create}><label>Endereço da nova loja <input name="slug" required pattern="[a-z0-9][a-z0-9-]{1,62}[a-z0-9]" placeholder="minha-loja" /></label><button>Criar espaço da loja</button></form>
    {store && <section className="card"><label>Loja <select value={store.id} onChange={e => setChosen(e.target.value)}>{stores.map(s => <option key={s.id} value={s.id}>{s.slug}</option>)}</select></label>
      <p>Assinatura: {subscription?.status ?? "aguardando confirmação"}</p>
      <button onClick={() => void load()}>Atualizar situação</button>
      {subscription?.status === "active" ? <ShopEditor key={store.id} db={db} store={store} /> : <p><a href="/checkout">Contratar assinatura</a></p>}
    </section>}
    {admin && <Admin db={db} stores={stores} subscriptions={subscriptions} />}
    <p role="status">{message}</p>
  </>;
}

function Admin({ db, stores, subscriptions }: { db: SupabaseClient; stores: Shop[]; subscriptions: Subscription[] }) {
  const [charges, setCharges] = useState<{ provider_payment_id: string; status: string; due_on: string }[]>([]);
  useEffect(() => { void db.from("billing_charges").select("provider_payment_id,status,due_on").order("due_on", { ascending: false }).limit(100).then(result => setCharges(result.data ?? [])); }, [db]);
  return <section className="card"><h2>Administração da plataforma</h2><h3>Lojas</h3><ul>{stores.map(s => <li key={s.id}>{s.slug} · {subscriptions.find(b => b.store_id === s.id)?.status ?? "sem assinatura"}</li>)}</ul><h3>Cobranças</h3><ul>{charges.map(c => <li key={c.provider_payment_id}>{c.due_on} · {c.status}</li>)}</ul></section>;
}

function ShopEditor({ db, store }: { db: SupabaseClient; store: Shop }) {
  const [theme, setTheme] = useState<Theme>({ ...defaultTheme, name: "", segment: "", ...store.draft });
  const [step, setStep] = useState(Math.max(2, store.onboarding_step));
  const [products, setProducts] = useState<(Product & { category_id?: string })[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [editing, setEditing] = useState<Product & { category_id?: string }>();
  const [status, setStatus] = useState("");
  const catalog: Catalog = { id: store.id, slug: store.slug, theme, products };
  const refresh = useCallback(async () => {
    const [p, o, c] = await Promise.all([db.from("products").select("id,category_id,name,description,price_cents,photos,variants(id,label,stock,price_cents)").eq("store_id", store.id), db.from("orders").select("id,channel,status,buyer").eq("store_id", store.id).order("created_at", { ascending: false }), db.from("categories").select("id,name").eq("store_id", store.id)]);
    setProducts(p.data ?? []); setOrders(o.data ?? []); setCategories(c.data ?? []);
    if (p.error ?? o.error ?? c.error) setStatus((p.error ?? o.error ?? c.error)?.message ?? "");
  }, [db, store.id]);
  useEffect(() => { void refresh(); }, [refresh]);

  async function saveTheme(next: number) {
    const { error } = await db.from("stores").update({ draft: theme, onboarding_step: next }).eq("id", store.id);
    if (error) setStatus(error.message);
    else { setStep(next); setStatus("Configuração salva."); }
  }

  async function saveProduct(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const id = editing?.id ?? crypto.randomUUID();
    const photos = String(form.get("photos")).split("\n").map(value => value.trim()).filter(value => /^https:\/\//i.test(value)).slice(0, 5);
    const options = String(form.get("options")).split("\n").filter(line => line.trim()).map((line, index) => {
      const [label, stock, price] = line.split("|").map(value => value.trim());
      return { id: editing?.variants[index]?.id, label, stock: stock === "" || stock === undefined ? null : Number(stock), price_cents: price ? Number(price) : null };
    });
    const { error } = await db.rpc("save_catalog_product", {
      shop: store.id, product: id, category: form.get("category") || null, product_name: form.get("name"),
      product_description: form.get("description"), product_price: Number(form.get("price")), photo_urls: photos, options,
    });
    if (error) { setStatus(error.message); return; }
    setEditing(undefined); setStatus("Produto salvo."); await refresh();
  }

  async function publish() {
    const saved = await db.from("stores").update({ draft: theme, onboarding_step: Math.max(6,step) }).eq("id", store.id);
    if (saved.error) { setStatus(saved.error.message); return; }
    const { error } = await db.rpc("publish_store", { shop: store.id });
    if (error) setStatus(error.message);
    else { setStep(7); setStatus("Loja publicada."); }
  }

  return <>
    <section className="card"><h2>{step < 7 ? `Configuração da loja · etapa ${step} de 7` : "Configuração da loja"}</h2>
      {(step === 2 || step === 7) && <><label>Nome <input value={theme.name} onChange={e => setTheme({ ...theme, name: e.target.value })} /></label><label>Segmento <input value={theme.segment} onChange={e => setTheme({ ...theme, segment: e.target.value })} /></label></>}
      {(step === 3 || step === 7) && <label>Par de fontes <select value={theme.font} onChange={e => setTheme({ ...theme, font: e.target.value })}><option value="editorial">Georgia e sans-serif</option><option value="moderno">Sans-serif moderna</option><option value="classico">Palatino e sans-serif</option></select></label>}
      {(step === 4 || step === 7) && <><label>Cor <input type="color" value={theme.accent} onChange={e => setTheme({ ...theme, accent: e.target.value })} /></label><label>URL do logo <input type="url" value={theme.logo ?? ""} onChange={e => setTheme({ ...theme, logo: e.target.value })} /></label><label>WhatsApp com DDI <input value={theme.whatsapp ?? ""} onChange={e => setTheme({ ...theme, whatsapp: e.target.value })} /></label></>}
      {(step === 5 || step === 7) && <label>Layout <select value={theme.layout} onChange={e => setTheme({ ...theme, layout: e.target.value as Theme["layout"] })}>{layouts.map(l => <option key={l}>{l}</option>)}</select></label>}
      {step < 6 && <button disabled={step === 2 && !theme.name.trim()} onClick={() => void saveTheme(step + 1)}>Salvar e continuar</button>}
      {step === 7 && <button onClick={() => void publish()}>Publicar alterações</button>}
      <p role="status">{status}</p>
    </section>
    {step >= 5 && <section className="card"><h2>Prévia da vitrine</h2><Storefront catalog={catalog} /></section>}
    {step >= 6 && <><section className="card"><h2>Produtos</h2><ul>{products.map(p => <li key={p.id}>{p.name} <button onClick={() => setEditing(p)}>Editar</button></li>)}</ul>
      <form key={editing?.id ?? "new"} onSubmit={saveProduct}><label>Nome <input name="name" required defaultValue={editing?.name} /></label><label>Descrição <textarea name="description" defaultValue={editing?.description} /></label><label>Preço em centavos <input name="price" type="number" min="0" required defaultValue={editing?.price_cents} /></label><label>Fotos por URL HTTPS, uma por linha <textarea name="photos" defaultValue={editing?.photos.join("\n")} /></label><label>Categoria <select name="category" defaultValue={editing?.category_id ?? ""}><option value="">Sem categoria</option>{categories.map(c => <option value={c.id} key={c.id}>{c.name}</option>)}</select></label><label>Variações. Uma por linha, no formato Nome | Estoque | Preço opcional em centavos <textarea name="options" required defaultValue={editing?.variants.map(v => `${v.label} | ${v.stock} | ${v.price_cents ?? ""}`).join("\n") ?? "Padrão | 1"} /></label><button>Salvar produto</button></form>
      {step === 6 && <button disabled={!products.length} onClick={() => void publish()}>Publicar loja</button>}
      <a href={`/loja/${store.slug}`}>Abrir vitrine</a>
    </section><section className="card"><h2>Categorias</h2><ul>{categories.map(c => <li key={c.id}>{c.name}</li>)}</ul><form onSubmit={async e => { e.preventDefault(); const form = new FormData(e.currentTarget); const {error}=await db.from("categories").insert({store_id:store.id,name:form.get("name")}); if(error)setStatus(error.message); else await refresh(); }}><label>Nova categoria <input name="name" required /></label><button>Adicionar categoria</button></form></section>
    <section className="card"><h2>Pedidos</h2><ul>{orders.map(o => <li key={o.id}>{o.buyer} · {o.channel} · {o.status}</li>)}</ul></section></>}
  </>;
}
