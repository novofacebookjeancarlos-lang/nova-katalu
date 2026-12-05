import { PrivatePreviewProvider } from "../../features/security-foundation/private-preview";
import { Purchases } from "../../features/purchases/index";
import { Marketing } from "../../features/marketing/index";
import { AIWorkspace } from "../../features/merchant-ai/workspace";
import { sections, type Section } from "./navigation";
import { LoadingState } from "../../ui/vitrina/dashboard";
import { Overview } from "./overview";
import type { SupabaseClient } from "@supabase/supabase-js";
import { defaultTheme, type SalesMode, type Theme } from "../../lib/catalog";
import { getThemeId, selectableThemeId } from "../../features/storefront/config/defaults";
import { OnboardingSteps } from "./onboarding-steps";
import { StorePreview } from "./store-preview";
import { Products } from "./products";
import { Orders } from "../../features/orders";
import { Customers } from "../../features/customers";
import { CatalogFinance } from "../../features/billing-reports/catalog-finance";
import { SalesReport } from "../../features/billing-reports";
import { Inventory } from "./inventory";
import { Categories } from "./categories";
import { CatalogImport } from "./catalog-import";
import { MerchantSettings, SalesSettings } from "./settings";
import { MerchantIntegrations } from "../../features/commerce/merchant-integrations";
import { MerchantShipping } from "../../features/storefront-checkout/merchant-shipping";
import { useShopEditorModel } from "./use-shop-editor-model";
import { OnboardingFinish } from "./onboarding-finish";
import { BasicStoreSetup } from "../../features/store-setup";

export type Shop = { id: string; slug: string; draft: Partial<Theme>; onboarding_step: number; suspended_at: string | null; sales_mode?: SalesMode };

export function ShopEditor({ db, store, section, newProduct, subscriptionActive, onSaved }: {
  db: SupabaseClient; store: Shop; section: Section; newProduct: boolean; subscriptionActive: boolean;
  onSaved: (theme: Theme, step: number) => void;
}) {
  const {creatingProduct,navigate,theme,setTheme,savingStep,salesMode,savingMode,step,
    panelOpen,products,orders,categories,dataReady,limits,loadFailed,status,setStatus,showSuccess,
    updateTheme,catalog,refresh,chooseMode,saveTheme,publish}=useShopEditorModel({
      db,store,section,newProduct,subscriptionActive,onSaved,
    });
  return <PrivatePreviewProvider db={db} shop={store.id}>
    <p className="merchant-feedback" role="status">{status}</p>
    {panelOpen && section !== "visao-geral" && section !== "produtos" && section !== "configuracao" && section !== "configurar-loja" && section !== "ia" && <h1 className="merchant-page-title">{sections.find(item => item.id === section)?.label}</h1>}
    {!panelOpen && <h1 className="merchant-page-title">Configure sua loja</h1>}
    {panelOpen && section !== "ia" && !dataReady && <LoadingState label="Carregando dados da loja"/>}
    {panelOpen && section !== "ia" && loadFailed && <div className="card" role="alert"><p>Não foi possível carregar todos os dados da loja.</p>
      <button type="button" onClick={() => void refresh()}>Tentar novamente</button></div>}
    {panelOpen && section === "visao-geral" && dataReady && !loadFailed &&
      <Overview categories={categories} slug={store.slug} products={products} orders={orders} published={step === 7} theme={theme} salesMode={salesMode} />}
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
    {panelOpen && section === "loja-config" && (salesMode==="storefront"?<SalesSettings catalog={catalog} mode="storefront" update={updateTheme} publish={publish} saving={savingStep}/>:<ModeNotice/>)}
    {panelOpen && section === "loja-integracoes" && (salesMode==="storefront"?<MerchantIntegrations db={db} storeId={store.id}/>:<ModeNotice/>)}
    {panelOpen && section === "loja-frete" && (salesMode==="storefront"?<MerchantShipping db={db} catalog={catalog} update={values=>{const persisted={...theme,...values};setTheme(persisted);onSaved(persisted,7);}}/>:<ModeNotice/>)}
    {panelOpen && section === "contas-pagar" && <CatalogFinance db={db} shop={store.id}/>}
    {panelOpen && section === "importar" && limits && !loadFailed && <CatalogImport db={db} shop={store.id} limits={limits} refresh={refresh} />}
    {panelOpen && section === "estoque" && <Inventory db={db} shop={store.id} products={products} refresh={refresh} notify={showSuccess} />}
    {panelOpen && section === "clientes" && <Customers db={db} shop={store.id} orders={orders} />}
    {panelOpen && section === "faturamento" && (salesMode==="catalog"?<CatalogFinance db={db} shop={store.id}/>:<SalesReport db={db} shop={store.id}/>)}
    {panelOpen && (section === "pedidos" || section === "catalogo-pedidos" || section === "loja-pedidos") &&
      <Orders key={section} db={db} shop={store.id} orders={section==="catalogo-pedidos"?orders.filter(o=>o.channel==="whatsapp"):section==="loja-pedidos"?orders.filter(o=>o.channel==="online"):orders} loading={!dataReady} refresh={refresh} notify={showSuccess} />}
  </PrivatePreviewProvider>;
}

function ModeNotice(){return <section className="vt-surface" style={{padding:20}}><h2>Recurso da loja virtual</h2><p>Seu plano atual é Catálogo. Para usar checkout online e frete integrado, consulte o suporte sobre a mudança de modalidade. Nenhum dado do catálogo será alterado aqui.</p><a href="/checkout">Ver planos e possibilidades de upgrade</a></section>;}
