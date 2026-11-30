import { useCallback, useEffect, useState } from "react";
import { Package, Upload, Warehouse, Tags, ShoppingBag, SlidersHorizontal, Eye } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { defaultTheme, layouts, type Catalog, type Theme } from "../../lib/catalog";
import { MediaField } from "../media-field";
import { Storefront } from "../storefront";
import { Products } from "./products";
import { Orders, type Order } from "./orders";
import { Inventory } from "./inventory";
import { Categories } from "./categories";
import { CatalogImport } from "./catalog-import";
import type { Category, MerchantProduct } from "./types";

export type Shop = { id: string; slug: string; draft: Partial<Theme>; onboarding_step: number; suspended_at: string | null };


const sections = [
  ["produtos", "Produtos", Package],
  ["importar", "Importar", Upload],
  ["estoque", "Estoque", Warehouse],
  ["categorias", "Categorias", Tags],
  ["pedidos", "Pedidos", ShoppingBag],
  ["configuracao", "Configuração", SlidersHorizontal],
  ["previa", "Prévia", Eye],
] as const;

export function ShopEditor({ db, store }: { db: SupabaseClient; store: Shop }) {
  const [theme, setTheme] = useState<Theme>({ ...defaultTheme, name: "", segment: "", ...store.draft });
  const [step, setStep] = useState(Math.max(2, store.onboarding_step));
  const [products, setProducts] = useState<MerchantProduct[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [section, setSection] = useState("produtos");
  const [status, setStatus] = useState("");
  const catalog: Catalog = { id: store.id, slug: store.slug, theme, products: products.filter(product => product.visible) };
  const refresh = useCallback(async () => {
    const [p, o, c] = await Promise.all([db.from("products").select("id,category_id,name,description,price_cents,sale_price_cents,photos,visible,sku,barcode,variants(id,label,stock,price_cents,photo,attributes,sku)").eq("store_id", store.id), db.from("orders").select("id,channel,status,buyer,total_cents,items,created_at,confirmed_at").eq("store_id", store.id).order("created_at", { ascending: false }), db.from("categories").select("id,name").eq("store_id", store.id)]);
    setProducts(p.data ?? []); setOrders(o.data ?? []); setCategories(c.data ?? []);
    if (p.error ?? o.error ?? c.error) setStatus((p.error ?? o.error ?? c.error)?.message ?? "");
  }, [db, store.id]);
  useEffect(() => { void refresh(); }, [refresh]);

  async function saveTheme(next: number) {
    const { error } = await db.from("stores").update({ draft: theme, onboarding_step: next }).eq("id", store.id);
    if (error) setStatus(error.message);
    else { setStep(next); setStatus("Configuração salva."); }
  }

  async function publish() {
    const saved = await db.from("stores").update({ draft: theme, onboarding_step: Math.max(6,step) }).eq("id", store.id);
    if (saved.error) { setStatus(saved.error.message); return; }
    const { error } = await db.rpc("publish_store", { shop: store.id });
    if (error) setStatus(error.message);
    else { setStep(7); setStatus("Loja publicada."); }
  }

  return <>
    {step === 7 && <nav className="merchant-sections" aria-label="Seções da loja">
      {sections.map(([id, label, Icon]) => <button key={id} type="button" aria-pressed={section === id} onClick={() => setSection(id)}>
        <Icon aria-hidden="true" />{label}
      </button>)}
    </nav>}
    <p className="merchant-feedback" role="status">{status}</p>
    {(step < 7 || section === "configuracao") && <section className="card" id="configuracao"><h2>{step < 7 ? `Configuração da loja · etapa ${step} de 7` : "Configuração da loja"}</h2>
      {(step === 2 || step === 7) && <><label>Nome <input value={theme.name} onChange={e => setTheme({ ...theme, name: e.target.value })} /></label><label>Segmento <input value={theme.segment} onChange={e => setTheme({ ...theme, segment: e.target.value })} /></label></>}
      {(step === 3 || step === 7) && <label>Par de fontes <select value={theme.font} onChange={e => setTheme({ ...theme, font: e.target.value })}><option value="editorial">Georgia e sans-serif</option><option value="moderno">Sans-serif moderna</option><option value="classico">Palatino e sans-serif</option></select></label>}
      {(step === 4 || step === 7) && <><label>Cor <input type="color" value={theme.accent} onChange={e => setTheme({ ...theme, accent: e.target.value })} /></label><MediaField db={db} shop={store.id} area="logo" onUploaded={([logo]) => setTheme(current => ({...current,logo}))} /><label>WhatsApp com DDI <input value={theme.whatsapp ?? ""} onChange={e => setTheme({ ...theme, whatsapp: e.target.value })} /></label></>}
      {(step === 5 || step === 7) && <label>Layout <select value={theme.layout} onChange={e => setTheme({ ...theme, layout: e.target.value as Theme["layout"] })}>{layouts.map(l => <option key={l}>{l}</option>)}</select></label>}
      {(step === 4 || step === 7) && <fieldset><legend>Banner da vitrine</legend>
        {theme.banner && <><img className="shop-banner" src={theme.banner} alt="Banner atual" />
          <button type="button" onClick={() => setTheme(current => ({ ...current, banner: undefined }))}>Remover banner</button></>}
        <MediaField db={db} shop={store.id} area="product" onUploaded={([banner]) => setTheme(current => ({ ...current, banner }))} />
      </fieldset>}
      {step < 6 && <button disabled={step === 2 && !theme.name.trim()} onClick={() => void saveTheme(step + 1)}>Salvar e continuar</button>}
      {step === 7 && <button onClick={() => void publish()}>Publicar alterações</button>}
    </section>}
    {((step >= 5 && step < 7) || (step === 7 && section === "previa")) &&
      <section className="card"><h2>Prévia da vitrine</h2><Storefront catalog={catalog} /></section>}
    {step >= 6 && <div hidden={step === 7 && section !== "produtos"}>
      <Products db={db} shop={store.id} products={products} categories={categories} refresh={refresh} notify={setStatus} />
      {step === 6 && <button disabled={!products.some(product => product.visible)} onClick={() => void publish()}>Publicar loja</button>}
      {step === 7 && <a href={`/loja/${store.slug}`}>Abrir vitrine</a>}
    </div>}
    {(step === 6 || (step === 7 && section === "categorias")) &&
      <Categories db={db} shop={store.id} categories={categories} refresh={refresh} notify={setStatus} />}
    {(step === 6 || (step === 7 && section === "importar")) && <CatalogImport db={db} shop={store.id} refresh={refresh} />}
    {step === 7 && section === "estoque" && <Inventory db={db} shop={store.id} products={products} refresh={refresh} notify={setStatus} />}
    {step === 7 && section === "pedidos" &&
      <Orders db={db} shop={store.id} orders={orders} refresh={refresh} notify={setStatus} />}
  </>;
}
