import { userErrorMessage } from "../../lib/user-errors";
import { AIWorkspace } from "../../features/merchant-ai/workspace";
import { getThemeId } from "../../features/storefront/config/defaults";
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { sections, type Section } from "./navigation";
import { LoadingState } from "../../ui/vitrina/dashboard";
import { Overview } from "./overview";
import type { SupabaseClient } from "@supabase/supabase-js";
import { defaultTheme, type Catalog, type SalesMode, type Theme } from "../../lib/catalog";
import { OnboardingSteps } from "./onboarding-steps";
import { StorePreview } from "./store-preview";
import { Products } from "./products";
import { Orders, type Order } from "../../features/orders";
import { Customers } from "../../features/customers";
import { CatalogFinance } from "../../features/billing-reports/catalog-finance";
import { SalesReport } from "../../features/billing-reports";
import { Inventory } from "./inventory";
import { Categories } from "./categories";
import { CatalogImport } from "./catalog-import";
import type { Category, MerchantProduct } from "./types";
import { MerchantSettings } from "./settings";
import { OnboardingFinish } from "./onboarding-finish";

export type Shop = { id: string; slug: string; draft: Partial<Theme>; onboarding_step: number; suspended_at: string | null; sales_mode?: SalesMode };


export function ShopEditor({ db, store, section, newProduct, subscriptionActive, onSaved }: {
  db: SupabaseClient; store: Shop; section: Section; newProduct: boolean; subscriptionActive: boolean;
  onSaved: (theme: Theme, step: number) => void;
}) {
  const creatingProduct = section === "produtos" && newProduct;
  const navigate = useNavigate({ from: "/painel" });
  const [theme, setTheme] = useState<Theme>({ ...defaultTheme, name: "", segment: "", ...store.draft, layoutId: getThemeId(store.draft?.layoutId) });
  const publishInFlight=useRef(false);
  const [savingStep, setSavingStep] = useState(false);
  const [salesMode, setSalesMode] = useState<SalesMode>(store.sales_mode ?? "catalog");
  const [savingMode, setSavingMode] = useState(false);
  const step = Math.max(2, store.onboarding_step);
  const panelOpen = subscriptionActive && step >= 6;
  const [products, setProducts] = useState<MerchantProduct[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [dataReady, setDataReady] = useState(false);
  const [ordersReady, setOrdersReady] = useState(false);
  const [coreFailed, setCoreFailed] = useState(false);
  const [ordersFailed, setOrdersFailed] = useState(false);
  const [status, setStatus] = useState("");
  const ordersNeeded = section === "visao-geral" || section === "pedidos" || section === "clientes";
  const loadFailed = coreFailed || (ordersNeeded && ordersFailed);
  const catalog: Catalog = { id: store.id, slug: store.slug, sales_mode: salesMode, theme, products: products.filter(product => product.visible) };
  const refreshCore = useCallback(async () => {
    const [p, c] = await Promise.all([
      db.from("products").select("id,category_id,name,description,price_cents,sale_price_cents,cost_cents,photos,visible,sku,barcode,variants(id,label,stock,price_cents,photo,attributes,sku)").eq("store_id", store.id),
      db.from("categories").select("id,name").eq("store_id", store.id),
    ]);
    setProducts(p.data ?? []); setCategories(c.data ?? []);
    setCoreFailed(!!(p.error ?? c.error));
    setDataReady(true);
  }, [db, store.id]);
  const refreshOrders = useCallback(async () => {
    const { data, error } = await db.from("orders")
      .select("id,order_code,catalog_checkout,channel,status,buyer,buyer_phone,customer_id,total_cents,items,created_at,confirmed_at")
      .eq("store_id", store.id).order("created_at", { ascending: false });
    setOrders(data ?? []);
    setOrdersFailed(!!error);
    setOrdersReady(true);
  }, [db, store.id]);
  const refresh = useCallback(async () => {
    if (ordersNeeded) await Promise.all([refreshCore(), refreshOrders()]);
    else await refreshCore();
  }, [ordersNeeded, refreshCore, refreshOrders]);
  useEffect(() => { if (panelOpen) void refreshCore(); }, [panelOpen, refreshCore]);
  useEffect(() => {
    if (!panelOpen || !ordersNeeded) return;
    setOrdersReady(false);
    void refreshOrders();
  }, [panelOpen, ordersNeeded, refreshOrders]);

  async function chooseMode(next: SalesMode) {
    if (savingMode || next === salesMode) return;
    setSavingMode(true);
    setStatus("");
    try {
      const { error } = await db.rpc("choose_store_sales_mode", { shop: store.id, mode: next });
      if (error) setStatus(userErrorMessage(error, "Não foi possível salvar a alteração. Tente novamente."));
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
      if (error) setStatus(userErrorMessage(error, "Não foi possível salvar a alteração. Tente novamente."));
      else { onSaved(theme, next); setStatus("Configuração salva."); return true; }
    } catch {
      setStatus("Não foi possível salvar a etapa. Tente novamente.");
    } finally {
      setSavingStep(false);
    }
  }

  async function publish(): Promise<boolean> {
    if(publishInFlight.current)return false;
    publishInFlight.current=true;
    setSavingStep(true);
    setStatus("");
    try {
      const saved = await db.from("stores").update({ draft: theme, onboarding_step: Math.max(6, step) }).eq("id", store.id);
      if (saved.error) { setStatus(userErrorMessage(saved.error, "Não foi possível salvar as configurações da loja. Tente novamente.")); return false; }
      const { error } = await db.rpc("publish_store", { shop: store.id });
      if (error) { setStatus(userErrorMessage(error, "Não foi possível salvar a alteração. Tente novamente.")); return false; }
      onSaved(theme, 7); setStatus("Loja publicada."); return true;
    } catch {
      setStatus("Não foi possível publicar a loja. Tente novamente."); return false;
    } finally { publishInFlight.current=false;setSavingStep(false); }
  }

  return <>
    <p className="merchant-feedback" role="status">{status}</p>
    {panelOpen && section !== "visao-geral" && section !== "produtos" && section !== "configuracao" && section !== "ia" && <h1 className="merchant-page-title">{sections.find(item => item.id === section)?.label}</h1>}
    {!panelOpen && <h1 className="merchant-page-title">Configure sua loja</h1>}
    {panelOpen && (!dataReady || (ordersNeeded && !ordersReady)) && <LoadingState label="Carregando dados da loja"/>}
    {panelOpen && loadFailed && <div className="card" role="alert"><p>Não foi possível carregar todos os dados da loja.</p>
      <button type="button" onClick={() => void refresh()}>Tentar novamente</button></div>}
    {panelOpen && section === "visao-geral" && dataReady && ordersReady && !loadFailed &&
      <Overview categories={categories} slug={store.slug} products={products} orders={orders} published={step === 7} />}
    {panelOpen && section === "configuracao" && <MerchantSettings db={db} catalog={catalog}
      publish={publish} saving={savingStep} update={values => setTheme(current => ({ ...current, ...values }))} />}
    {step < 6 && <OnboardingSteps theme={theme} saving={savingStep}
      update={values => setTheme(current => ({ ...current, ...values }))}
      onNext={async () => {
        if (await saveTheme(6) && !subscriptionActive)
          await navigate({ to: "/checkout" });
      }} />}
    {step === 6 && !panelOpen && <div className="onboarding-final-layout">
      <OnboardingFinish salesMode={salesMode} saving={savingStep || savingMode}
        onEdit={() => void saveTheme(5)} onUseCatalog={() => void chooseMode("catalog")} />
    </div>}
    {panelOpen && section === "ia" && <AIWorkspace db={db} shop={store.id} onApplied={async purpose=>{
        if(purpose==="banner"){
          const fresh=await db.from("stores").select("draft,onboarding_step").eq("id",store.id).single();
          if(!fresh.error&&fresh.data){
            const persisted:Theme={...defaultTheme,...fresh.data.draft,layoutId:getThemeId(fresh.data.draft?.layoutId)};
            setTheme(current=>({...current,banners:persisted.banners,banner:persisted.banner}));
            onSaved(persisted,fresh.data.onboarding_step);
          }else setStatus("O banner foi aplicado. Recarregue o painel antes de salvar a aparência.");
        }
        await refresh();
      }}/>} 
    {panelOpen && section === "previa" && <StorePreview catalog={catalog} />}
    {panelOpen && section === "produtos" && <>
      <Products key={creatingProduct ? "new" : "list"} startNew={creatingProduct} loading={!dataReady}
        onCloseNew={() => void navigate({ search: { secao: "produtos", novo: undefined }, replace: true })}
        db={db} shop={store.id} products={products} categories={categories} refresh={refresh} notify={setStatus} />
      {step === 6 && !creatingProduct && <div className="onboarding-finish-actions">
        {!products.some(product => product.visible) && <p>Cadastre um produto visível para publicar sua vitrine.</p>}
        <button disabled={savingStep || loadFailed || !products.some(product => product.visible)} onClick={() => void publish()}>
          {savingStep ? "Publicando…" : "Publicar minha vitrine"}
        </button>
      </div>}
    </>}
    {panelOpen && section === "categorias" &&
      <Categories db={db} shop={store.id} categories={categories} products={products} refresh={refresh} notify={setStatus} />}
    {panelOpen && section === "importar" && <CatalogImport db={db} shop={store.id} refresh={refresh} />}
    {panelOpen && section === "estoque" && <Inventory db={db} shop={store.id} products={products} refresh={refresh} notify={setStatus} />}
    {panelOpen && section === "clientes" && <Customers db={db} shop={store.id} orders={orders} />}
    {panelOpen && section === "faturamento" && (salesMode==="catalog"?<CatalogFinance db={db} shop={store.id}/>:<SalesReport db={db} shop={store.id}/>)}
    {panelOpen && section === "pedidos" &&
      <Orders db={db} shop={store.id} orders={orders} loading={!dataReady || !ordersReady} refresh={refresh} notify={setStatus} />}
  </>;
}
