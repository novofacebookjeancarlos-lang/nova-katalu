import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { sections, type Section } from "./navigation";
import { Appearance } from "./appearance";
import { Overview } from "./overview";
import type { SupabaseClient } from "@supabase/supabase-js";
import { defaultTheme, layouts, type Catalog, type SalesMode, type Theme } from "../../lib/catalog";
import { MediaField } from "../media-field";
import { Storefront } from "../storefront";
import { StorePreview } from "./store-preview";
import { Products } from "./products";
import { Orders, type Order } from "../../features/orders";
import { Customers } from "../../features/customers";
import { SalesReport } from "../../features/billing-reports";
import { Inventory } from "./inventory";
import { Categories } from "./categories";
import { CatalogImport } from "./catalog-import";
import type { Category, MerchantProduct } from "./types";

export type Shop = { id: string; slug: string; draft: Partial<Theme>; onboarding_step: number; suspended_at: string | null; sales_mode?: SalesMode };


export function ShopEditor({ db, store, section, newProduct, onSaved }: {
  db: SupabaseClient; store: Shop; section: Section; newProduct: boolean; onSaved: (theme: Theme, step: number) => void;
}) {
  const creatingProduct = section === "produtos" && newProduct;
  const navigate = useNavigate({ from: "/painel" });
  const [theme, setTheme] = useState<Theme>({ ...defaultTheme, name: "", segment: "", ...store.draft });
  const [savingStep, setSavingStep] = useState(false);
  const [uploading, setUploading] = useState(0);
  const trackUpload = (busy: boolean) => setUploading(count => count + (busy ? 1 : -1));
  const step = Math.max(2, store.onboarding_step);
  const [products, setProducts] = useState<MerchantProduct[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [dataReady, setDataReady] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [status, setStatus] = useState("");
  const catalog: Catalog = { id: store.id, slug: store.slug, sales_mode: store.sales_mode, theme, products: products.filter(product => product.visible) };
  const refresh = useCallback(async () => {
    const [p, o, c] = await Promise.all([db.from("products").select("id,category_id,name,description,price_cents,sale_price_cents,cost_cents,photos,visible,sku,barcode,variants(id,label,stock,price_cents,photo,attributes,sku)").eq("store_id", store.id), db.from("orders").select("id,channel,status,buyer,customer_id,total_cents,items,created_at,confirmed_at").eq("store_id", store.id).order("created_at", { ascending: false }), db.from("categories").select("id,name").eq("store_id", store.id)]);
    setProducts(p.data ?? []); setOrders(o.data ?? []); setCategories(c.data ?? []);
    setLoadFailed(!!(p.error ?? o.error ?? c.error));
    setDataReady(true);
  }, [db, store.id]);
  useEffect(() => { void refresh(); }, [refresh]);

  async function saveTheme(next: number) {
    setSavingStep(true);
    setStatus("");
    try {
      const { error } = await db.from("stores").update({ draft: theme, onboarding_step: next }).eq("id", store.id);
      if (error) setStatus(error.message);
      else { onSaved(theme, next); setStatus("Configuração salva."); }
    } catch {
      setStatus("Não foi possível salvar a etapa. Tente novamente.");
    } finally {
      setSavingStep(false);
    }
  }

  async function publish() {
    setSavingStep(true);
    setStatus("");
    try {
      const saved = await db.from("stores").update({ draft: theme, onboarding_step: Math.max(6, step) }).eq("id", store.id);
      if (saved.error) { setStatus(saved.error.message); return; }
      const { error } = await db.rpc("publish_store", { shop: store.id });
      if (error) setStatus(error.message);
      else { onSaved(theme, 7); setStatus("Loja publicada."); }
    } catch {
      setStatus("Não foi possível publicar a loja. Tente novamente.");
    } finally {
      setSavingStep(false);
    }
  }

  return <>
    <p className="merchant-feedback" role="status">{status}</p>
    {step === 7 && section !== "visao-geral" && section !== "produtos" && section !== "configuracao" && <h1 className="merchant-page-title">{sections.find(item => item.id === section)?.label}</h1>}
    {step < 7 && <h1 className="merchant-page-title">Configure sua loja</h1>}
    {!dataReady && <p role="status">Carregando dados da loja…</p>}
    {loadFailed && <div className="card" role="alert"><p>Não foi possível carregar todos os dados da loja.</p>
      <button type="button" onClick={() => void refresh()}>Tentar novamente</button></div>}
    {step === 7 && section === "visao-geral" && dataReady && !loadFailed &&
      <Overview slug={store.slug} products={products} orders={orders} />}
    {step === 7 && section === "configuracao" && <Appearance db={db} catalog={catalog} publish={publish}
      update={values => setTheme(current => ({ ...current, ...values }))} />}
    {step < 7 && <section className="card shop-settings onboarding-step" id="configuracao"><p className="onboarding-counter">Etapa {step - 1} de 5</p><h2>{step === 2 ? "Vamos começar" : step === 3 ? "Escolha sua tipografia" : step === 4 ? "Personalize sua loja" : step === 5 ? "Escolha seu layout" : "Sua loja está quase pronta"}</h2>
      <p className="remote-onboarding-copy">{step === 2 ? "Conte um pouco sobre seu negócio para prepararmos seu espaço." : step === 3 ? "Escolha a personalidade visual dos títulos da sua loja." : step === 4 ? "Adicione sua identidade visual e os canais de contato." : step === 5 ? "Defina como seus produtos serão apresentados aos clientes." : "Revise seus produtos e publique quando estiver pronto."}</p>
      <p>Modo de venda: <strong>{store.sales_mode === "storefront" ? "Loja Virtual" : "Catálogo por WhatsApp"}</strong></p>
      {(step === 2) && <><label>Nome <input value={theme.name} onChange={e => setTheme({ ...theme, name: e.target.value })} /></label><label>Segmento <input value={theme.segment} onChange={e => setTheme({ ...theme, segment: e.target.value })} /></label></>}
      {(step === 3) && <label>Par de fontes <select value={theme.font} onChange={e => setTheme({ ...theme, font: e.target.value })}><option value="editorial">Georgia e sans-serif</option><option value="moderno">Sans-serif moderna</option><option value="classico">Palatino e sans-serif</option></select></label>}
      {(step === 4) && <><label>Cor <input type="color" value={theme.accent} onChange={e => setTheme({ ...theme, accent: e.target.value })} /></label><MediaField db={db} shop={store.id} area="logo" onUploadChange={trackUpload} onUploaded={([logo]) => setTheme(current => ({...current,logo}))} /><label>WhatsApp com DDI <input value={theme.whatsapp ?? ""} onChange={e => setTheme({ ...theme, whatsapp: e.target.value })} /></label></>}
      {(step === 5) && <label>Layout <select value={theme.layout} onChange={e => setTheme({ ...theme, layout: e.target.value as Theme["layout"] })}>{layouts.map(l => <option key={l}>{l}</option>)}</select></label>}
      {(step === 4) && <fieldset><legend>Banner da vitrine</legend>
        {theme.banner && <><img className="shop-banner" src={theme.banner} alt="Banner atual" />
          <button type="button" onClick={() => setTheme(current => ({ ...current, banner: undefined }))}>Remover banner</button></>}
        <MediaField db={db} shop={store.id} area="product" onUploadChange={trackUpload} onUploaded={([banner]) => setTheme(current => ({ ...current, banner }))} />
      </fieldset>}
      <div className="onboarding-actions">
        {step > 2 && <button type="button" className="onboarding-back" disabled={savingStep || uploading > 0} onClick={() => void saveTheme(step - 1)}>Voltar</button>}
        {step < 6 && <button type="button" disabled={savingStep || uploading > 0 || (step === 2 && !theme.name.trim())}
          onClick={() => void saveTheme(step + 1)}>{savingStep ? "Salvando…" : "Salvar e continuar"}</button>}
      </div>
    </section>}
    {step >= 5 && step < 7 && <section className="card"><Storefront catalog={catalog} preview /></section>}
    {step === 7 && section === "previa" && <StorePreview catalog={catalog} />}
    {step >= 6 && <div hidden={step === 7 && section !== "produtos"}>
      <Products onboarding={step === 6} key={creatingProduct ? "new" : "list"} startNew={step === 7 && creatingProduct}
        onCloseNew={() => void navigate({ search: { secao: "produtos", novo: undefined }, replace: true })}
        db={db} shop={store.id} products={products} categories={categories} refresh={refresh} notify={setStatus} />
      {step === 6 && <button disabled={savingStep || loadFailed || !products.some(product => product.visible)} onClick={() => void publish()}>{savingStep ? "Aguarde…" : "Publicar loja"}</button>}
    </div>}
    {(step === 6 || (step === 7 && section === "categorias")) &&
      <Categories db={db} shop={store.id} categories={categories} products={products} refresh={refresh} notify={setStatus} />}
    {(step === 6 || (step === 7 && section === "importar")) && <CatalogImport db={db} shop={store.id} refresh={refresh} />}
    {step === 7 && section === "estoque" && <Inventory db={db} shop={store.id} products={products} refresh={refresh} notify={setStatus} />}
    {step === 7 && section === "clientes" && <Customers db={db} shop={store.id} />}
    {step === 7 && section === "faturamento" && <SalesReport db={db} shop={store.id} />}
    {step === 7 && section === "pedidos" &&
      <Orders db={db} shop={store.id} orders={orders} refresh={refresh} notify={setStatus} />}
  </>;
}
