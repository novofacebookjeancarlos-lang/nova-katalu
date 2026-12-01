import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { sections, type Section } from "./navigation";
import { Appearance } from "./appearance";
import { Overview } from "./overview";
import type { SupabaseClient } from "@supabase/supabase-js";
import { defaultTheme, type Catalog, type SalesMode, type Theme } from "../../lib/catalog";
import { OnboardingSteps } from "./onboarding-steps";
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
import { MerchantIntegrations } from "../../features/commerce/merchant-integrations";

export type Shop = { id: string; slug: string; draft: Partial<Theme>; onboarding_step: number; suspended_at: string | null; sales_mode?: SalesMode };


export function ShopEditor({ db, store, section, newProduct, subscriptionActive, onSaved }: {
  db: SupabaseClient; store: Shop; section: Section; newProduct: boolean; subscriptionActive: boolean;
  onSaved: (theme: Theme, step: number) => void;
}) {
  const creatingProduct = section === "produtos" && newProduct;
  const navigate = useNavigate({ from: "/painel" });
  const [theme, setTheme] = useState<Theme>({ ...defaultTheme, name: "", segment: "", ...store.draft });
  const [savingStep, setSavingStep] = useState(false);
  const [salesMode, setSalesMode] = useState<SalesMode>(store.sales_mode ?? "catalog");
  const [savingMode, setSavingMode] = useState(false);
  const [uploading, setUploading] = useState(0);
  const trackUpload = (busy: boolean) => setUploading(count => count + (busy ? 1 : -1));
  const step = Math.max(2, store.onboarding_step);
  const [products, setProducts] = useState<MerchantProduct[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [dataReady, setDataReady] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [status, setStatus] = useState("");
  const catalog: Catalog = { id: store.id, slug: store.slug, sales_mode: salesMode, theme, products: products.filter(product => product.visible) };
  const refresh = useCallback(async () => {
    const [p, o, c] = await Promise.all([db.from("products").select("id,category_id,name,description,price_cents,sale_price_cents,cost_cents,photos,visible,sku,barcode,variants(id,label,stock,price_cents,photo,attributes,sku)").eq("store_id", store.id), db.from("orders").select("id,channel,status,buyer,customer_id,total_cents,items,created_at,confirmed_at").eq("store_id", store.id).order("created_at", { ascending: false }), db.from("categories").select("id,name").eq("store_id", store.id)]);
    setProducts(p.data ?? []); setOrders(o.data ?? []); setCategories(c.data ?? []);
    setLoadFailed(!!(p.error ?? o.error ?? c.error));
    setDataReady(true);
  }, [db, store.id]);
  useEffect(() => { void refresh(); }, [refresh]);

  async function chooseMode(next: SalesMode) {
    if (savingMode || next === salesMode) return;
    setSavingMode(true);
    setStatus("");
    try {
      const { error } = await db.rpc("choose_store_sales_mode", { shop: store.id, mode: next });
      if (error) setStatus(error.message);
      else setSalesMode(next);
    } catch {
      setStatus("Não foi possível atualizar a modalidade. Tente novamente.");
    } finally {
      setSavingMode(false);
    }
  }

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
    {salesMode === "storefront" &&
      ((step === 6 && subscriptionActive) || (step === 7 && section === "configuracao")) &&
      <MerchantIntegrations db={db} storeId={store.id} />}
    {step < 6 && <OnboardingSteps db={db} storeId={store.id} salesMode={salesMode} onSalesModeChange={chooseMode}
      theme={theme} step={step} saving={savingStep || savingMode} uploading={uploading} trackUpload={trackUpload}
      update={values => setTheme(current => ({ ...current, ...values }))}
      onBack={() => void saveTheme(step - 1)} onNext={() => void saveTheme(step + 1)} />}
    {step === 6 && <section className="onboarding-finish-intro" aria-label="Última etapa">
      <span className="onboarding-counter">Etapa 5 de 5</span>
      <h2>{subscriptionActive ? "Seu catálogo está quase no ar" : "Configuração salva. Escolha sua assinatura"}</h2>
      {subscriptionActive ? <p>Adicione pelo menos um produto visível. Depois, publique a vitrine e compartilhe o link.</p> :
        <>
          <p>Você concluiu a pré-configuração. O catálogo ainda não está publicado; contrate sua assinatura para cadastrar produtos e continuar.</p>
          <a className="button" href="/checkout">Contratar assinatura</a>
        </>}
    </section>}
    {step >= 5 && step < 7 && <section className="card"><Storefront catalog={catalog} preview /></section>}
    {step === 7 && section === "previa" && <StorePreview catalog={catalog} />}
    {step >= 6 && (step !== 6 || subscriptionActive) && <div hidden={step === 7 && section !== "produtos"}>
      <Products onboarding={step === 6} key={creatingProduct ? "new" : "list"} startNew={step === 7 && creatingProduct}
        onCloseNew={() => void navigate({ search: { secao: "produtos", novo: undefined }, replace: true })}
        db={db} shop={store.id} products={products} categories={categories} refresh={refresh} notify={setStatus} />
      {step === 6 && <div className="onboarding-finish-actions">
        {!products.some(product => product.visible) && <p role="status">Publique pelo menos um produto para habilitar esta etapa.</p>}
        <button disabled={savingStep || loadFailed || !products.some(product => product.visible)} onClick={() => void publish()}>
          {savingStep ? "Publicando…" : "Publicar minha vitrine"}
        </button>
      </div>}
    </div>}
    {((step === 6 && subscriptionActive) || (step === 7 && section === "categorias")) &&
      <Categories db={db} shop={store.id} categories={categories} products={products} refresh={refresh} notify={setStatus} />}
    {((step === 6 && subscriptionActive) || (step === 7 && section === "importar")) && <CatalogImport db={db} shop={store.id} refresh={refresh} />}
    {step === 7 && section === "estoque" && <Inventory db={db} shop={store.id} products={products} refresh={refresh} notify={setStatus} />}
    {step === 7 && section === "clientes" && <Customers db={db} shop={store.id} />}
    {step === 7 && section === "faturamento" && <SalesReport db={db} shop={store.id} />}
    {step === 7 && section === "pedidos" &&
      <Orders db={db} shop={store.id} orders={orders} refresh={refresh} notify={setStatus} />}
  </>;
}
