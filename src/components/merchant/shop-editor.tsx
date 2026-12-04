import { useActionNotification } from "../../ui/vitrina/action-feedback";
import { Purchases } from "../../features/purchases/index";
import { Marketing } from "../../features/marketing/index";
import { userErrorMessage } from "../../lib/user-errors";
import { variantPhotoIndex } from "../../lib/product-photo";
import { AIWorkspace } from "../../features/merchant-ai/workspace";
import { getThemeId,selectableThemeId } from "../../features/storefront/config/defaults";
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
import { loadMerchantProducts } from "./load-products";
import { isMerchantLimits, type MerchantLimits } from "../../features/platform-subscription/merchant-limits";
import { Orders, type Order } from "../../features/orders";
import { Customers } from "../../features/customers";
import { CatalogFinance } from "../../features/billing-reports/catalog-finance";
import { SalesReport } from "../../features/billing-reports";
import { Inventory } from "./inventory";
import { Categories } from "./categories";
import { CatalogImport } from "./catalog-import";
import type { Category, MerchantProduct } from "./types";
import { MerchantSettings, SalesSettings } from "./settings";
import { MerchantIntegrations } from "../../features/commerce/merchant-integrations";
import { MerchantShipping } from "../../features/storefront-checkout/merchant-shipping";
import { OnboardingFinish } from "./onboarding-finish";
import { BasicStoreSetup } from "../../features/store-setup";

export type Shop = { id: string; slug: string; draft: Partial<Theme>; onboarding_step: number; suspended_at: string | null; sales_mode?: SalesMode };

/** Only the merchant's changed keys are sent; logistics and banners in another
 * tab cannot be overwritten by a stale full-draft snapshot. */
function editableThemePatch(saved:Partial<Theme>,next:Theme):Record<string,unknown>{
  const patch:Record<string,unknown>={};
  const previous=saved as Record<string,unknown>;
  for(const [key,value] of Object.entries(next)){
    if(key==="settings"){
      const prior=(previous.settings??{}) as Record<string,unknown>;
      const edited=(value??{}) as Record<string,unknown>;
      const settings:Record<string,unknown>={};
      for(const [name,setting] of Object.entries(edited)){
        // Shipping is saved independently in the operational settings RPC.
        if(name==="originPostalCode"||name==="allowPickup")continue;
        if(JSON.stringify(setting)!==JSON.stringify(prior[name]))settings[name]=setting;
      }
      if(Object.keys(settings).length)patch.settings=settings;
    }else if(JSON.stringify(previous[key])!==JSON.stringify(value)){
      patch[key]=value;
    }
  }
  return patch;
}


export function ShopEditor({ db, store, section, newProduct, subscriptionActive, onSaved }: {
  db: SupabaseClient; store: Shop; section: Section; newProduct: boolean; subscriptionActive: boolean;
  onSaved: (theme: Theme, step: number) => void;
}) {
  const creatingProduct = section === "produtos" && newProduct;
  const navigate = useNavigate({ from: "/painel" });
  const [theme, setTheme] = useState<Theme>({ ...defaultTheme, name: "", segment: "", ...store.draft, layoutId: store.onboarding_step<6?selectableThemeId(store.draft?.layoutId):getThemeId(store.draft?.layoutId) });
  const publishInFlight=useRef(false);
  const savedDraftRef=useRef<Partial<Theme>>(store.draft);
  const savedRevisionRef=useRef<number|null>(null);
  const [savingStep, setSavingStep] = useState(false);
  const [salesMode, setSalesMode] = useState<SalesMode>(store.sales_mode ?? "catalog");
  const [savingMode, setSavingMode] = useState(false);
  const step = Math.max(2, store.onboarding_step);
  const panelOpen = subscriptionActive && step >= 6;
  const [products, setProducts] = useState<MerchantProduct[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [dataReady, setDataReady] = useState(false);
  const [limits,setLimits]=useState<MerchantLimits>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [status, setStatus] = useState("");
  const toast=useActionNotification();
  function showSuccess(message:string){setStatus(message);toast("success",message);}
  function showError(message:string){setStatus(message);toast("error",message);}
  const updateTheme=(values:Partial<Theme>)=>setTheme(current=>({...current,...values}));
  const catalog: Catalog = { id: store.id, slug: store.slug, sales_mode: salesMode, theme, products: products.filter(product => product.visible) };
  const refresh = useCallback(async () => {
    const [p, o, c, l] = await Promise.all([loadMerchantProducts(db,store.id), db.from("orders").select("id,order_code,catalog_checkout,channel,status,payment_status,buyer,buyer_phone,customer_id,total_cents,items,created_at,confirmed_at").eq("store_id", store.id).order("created_at", { ascending: false }), db.from("categories").select("id,name").eq("store_id", store.id),db.rpc("merchant_plan_limits",{shop:store.id})]);
    setLimits(isMerchantLimits(l.data)?l.data:undefined);
    const loadedProducts = p.data ?? [];
    const images = variantPhotoIndex(loadedProducts);
    setProducts(loadedProducts); setOrders((o.data ?? []).map((order: Order) => ({ ...order, items: order.items.map(item => ({ ...item, photo: item.photo || images.get(item.variant) })) }))); setCategories(c.data ?? []);
    setLoadFailed(!!(p.error ?? o.error ?? c.error ?? l.error)||!isMerchantLimits(l.data));
    setDataReady(true);
  }, [db, store.id]);
  useEffect(() => { if (panelOpen) void refresh(); }, [panelOpen, refresh]);

  async function chooseMode(next: SalesMode) {
    if (savingMode || next === salesMode) return;
    setSavingMode(true);
    setStatus("");
    try {
      const { error } = await db.rpc("choose_store_sales_mode", { shop: store.id, mode: next });
      if (error) showError(userErrorMessage(error, "Não foi possível salvar a alteração. Tente novamente."));
      else {setSalesMode(next);showSuccess("Modalidade da loja atualizada.");}
    } catch {
      showError("Não foi possível atualizar a modalidade. Tente novamente.");
    } finally {
      setSavingMode(false);
    }
  }

  async function saveTheme(next:number,nextTheme:Theme=theme):Promise<boolean>{
    if(savingStep)return false;
    setSavingStep(true);setStatus("");
    try{
      const expected=savedDraftRef.current;
      const patch=editableThemePatch(expected,nextTheme);
      const {data,error}=await db.rpc("save_store_theme_patch",{
        p_store:store.id,p_expected:expected,p_patch:patch,p_onboarding:next,
      });
      if(error||!data||typeof data!=="object"||!data.draft||
        !Number.isSafeInteger(Number(data.revision))){
        if(error?.message?.includes("STORE_CONCURRENT_EDIT"))
          showError("Outra aba alterou estas informações. Suas edições continuam aqui; confira e atualize a página antes de tentar novamente.");
        else if(error?.message?.includes("STORE_SESSION_INVALID"))
          showError("Sua sessão foi encerrada. Entre novamente para salvar.");
        else showError(userErrorMessage(error,"Não foi possível confirmar o salvamento."));
        return false;
      }
      const persisted=data.draft as Partial<Theme>;
      const revision=Number(data.revision);
      savedDraftRef.current=persisted;
      savedRevisionRef.current=revision;
      const freshTheme={...defaultTheme,...persisted,layoutId:getThemeId(persisted.layoutId)};
      setTheme(freshTheme);
      onSaved(freshTheme,next);
      showSuccess("Configuração salva e confirmada.");
      return true;
    }catch{
      showError("Não foi possível salvar a alteração. Confira sua conexão.");
      return false;
    }finally{setSavingStep(false);}
  }

  async function publish():Promise<boolean>{
    if(publishInFlight.current)return false;
    publishInFlight.current=true;
    setStatus("");
    try{
      if(!await saveTheme(Math.max(6,step),theme))return false;
      const revision=savedRevisionRef.current;
      if(revision===null){showError("Salvamento não confirmado. Tente novamente.");return false;}
      const {data,error}=await db.rpc("publish_store_if_revision",{
        p_store:store.id,p_expected_revision:revision,
      });
      if(error||data!==true){
        if(error?.message?.includes("STORE_CONCURRENT_EDIT"))
          showError("Outra aba alterou o rascunho. Confira as informações antes de publicar.");
        else showError(userErrorMessage(error,"Não foi possível confirmar a publicação."));
        return false;
      }
      onSaved({...defaultTheme,...savedDraftRef.current},7);
      showSuccess("Vitrine publicada e confirmada.");
      return true;
    }catch{
      showError("Não foi possível publicar a loja. Tente novamente.");
      return false;
    }finally{publishInFlight.current=false;}
  }

  return <>
    <p className="merchant-feedback" role="status">{status}</p>
    {panelOpen && section !== "visao-geral" && section !== "produtos" && section !== "configuracao" && section !== "configurar-loja" && section !== "ia" && <h1 className="merchant-page-title">{sections.find(item => item.id === section)?.label}</h1>}
    {!panelOpen && <h1 className="merchant-page-title">Configure sua loja</h1>}
    {panelOpen && section !== "ia" && !dataReady && <LoadingState label="Carregando dados da loja"/>}
    {panelOpen && section !== "ia" && loadFailed && <div className="card" role="alert"><p>Não foi possível carregar todos os dados da loja.</p>
      <button type="button" onClick={() => void refresh()}>Tentar novamente</button></div>}
    {panelOpen && section === "visao-geral" && dataReady && !loadFailed &&
      <Overview categories={categories} slug={store.slug} products={products} orders={orders} published={step === 7} />}
    {panelOpen && section === "configurar-loja" && <BasicStoreSetup key={salesMode} db={db} catalog={catalog} published={step===7} saving={savingStep} save={async next=>Boolean(await saveTheme(step,next))} publish={publish}/>}
    {panelOpen && section === "configuracao" && <MerchantSettings db={db} catalog={catalog}
      publish={publish} saving={savingStep} update={values => setTheme(current => ({ ...current, ...values }))} />}
    {step < 6 && <OnboardingSteps theme={theme} saving={savingStep}
      update={values => setTheme(current => ({ ...current, ...values }))}
      onNext={async () => {
        if (await saveTheme(6,{...theme,layoutId:selectableThemeId(theme.layoutId)}) && !subscriptionActive)
          await navigate({ to: "/checkout" });
      }} />}
    {step === 6 && !panelOpen && <div className="onboarding-final-layout">
      <OnboardingFinish salesMode={salesMode} saving={savingStep || savingMode}
        onEdit={() => void saveTheme(5)} onUseCatalog={() => void chooseMode("catalog")} />
    </div>}
    {panelOpen && section === "ia" && <AIWorkspace products={products} db={db} shop={store.id} onApplied={async purpose=>{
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
    {panelOpen && section === "produtos" && dataReady && !loadFailed && limits && <>
      <Products key={creatingProduct ? "new" : "list"} startNew={creatingProduct} loading={!dataReady}
        onCloseNew={() => void navigate({ search: { secao: "produtos", novo: undefined }, replace: true })}
        db={db} shop={store.id} products={products} categories={categories} limits={limits} refresh={refresh} notify={showSuccess} />
      {step === 6 && !creatingProduct && <div className="onboarding-finish-actions">
        {!products.some(product => product.visible) && <p>Cadastre um produto visível para publicar sua vitrine.</p>}
        <button disabled={savingStep || loadFailed || !products.some(product => product.visible)} onClick={() => void publish()}>
          {savingStep ? "Publicando…" : "Publicar minha vitrine"}
        </button>
      </div>}
    </>}
    {panelOpen && section === "categorias" &&
      <Categories db={db} shop={store.id} categories={categories} products={products} refresh={refresh} notify={showSuccess} />}
    {panelOpen && section === "compras" && dataReady && !loadFailed && <Purchases db={db} shop={store.id} products={products} refresh={refresh} />}
    {panelOpen && section === "marketing" && (salesMode==="storefront"?<Marketing db={db} shop={store.id} storefrontHref={"/loja/"+encodeURIComponent(store.slug)} />:<ModeNotice/>)}
    {panelOpen && section === "catalogo-config" && <SalesSettings catalog={catalog} mode="catalog" update={updateTheme} publish={publish} saving={savingStep}/>}
    {panelOpen && section === "loja-config" && <SalesSettings catalog={catalog} mode="storefront" update={updateTheme} publish={publish} saving={savingStep}/>}
    {panelOpen && section === "loja-integracoes" && (salesMode==="storefront"?<MerchantIntegrations db={db} storeId={store.id}/>:<ModeNotice/>)}
    {panelOpen && section === "loja-frete" && (salesMode==="storefront"?<MerchantShipping db={db} catalog={catalog} update={values=>{const persisted={...theme,...values};setTheme(persisted);onSaved(persisted,7);}}/>:<ModeNotice/>)}
    {panelOpen && section === "contas-pagar" && <CatalogFinance db={db} shop={store.id}/>}
    {panelOpen && section === "importar" && limits && !loadFailed && <CatalogImport db={db} shop={store.id} limits={limits} refresh={refresh} />}
    {panelOpen && section === "estoque" && <Inventory db={db} shop={store.id} products={products} refresh={refresh} notify={showSuccess} />}
    {panelOpen && section === "clientes" && <Customers db={db} shop={store.id} orders={orders} />}
    {panelOpen && section === "faturamento" && (salesMode==="catalog"?<CatalogFinance db={db} shop={store.id}/>:<SalesReport db={db} shop={store.id}/>)}
    {panelOpen && (section === "pedidos" || section === "catalogo-pedidos" || section === "loja-pedidos") &&
      <Orders key={section} db={db} shop={store.id} orders={section==="catalogo-pedidos"?orders.filter(o=>o.channel==="whatsapp"):section==="loja-pedidos"?orders.filter(o=>o.channel==="online"):orders} loading={!dataReady} refresh={refresh} notify={showSuccess} />}
  </>;
}

function ModeNotice(){return <section className="vt-surface" style={{padding:20}}><h2>Recurso da loja virtual</h2><p>Seu plano atual é Catálogo. Para usar checkout online e frete integrado, consulte o suporte sobre a mudança de modalidade. Nenhum dado do catálogo será alterado aqui.</p><a href="/checkout">Consultar meu plano</a></section>;}
