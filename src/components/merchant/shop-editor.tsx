import { PrivatePreviewProvider } from "../../features/security-foundation/private-preview";
import { Purchases } from "../../features/purchases/index";
import { Marketing } from "../../features/marketing/index";
import { AIWorkspace } from "../../features/merchant-ai/workspace";
import { sections, type Section } from "./navigation";
import { UiIsland, Card, Skeleton, Button as ActionButton, InlineNotice as InlineStatus, State } from "../../ui";
import { Overview, OverviewLoading, OverviewError } from "./overview";
import { useMerchantOverview } from "./use-merchant-overview";
import type { SupabaseClient } from "@supabase/supabase-js";
import { defaultTheme, type SalesMode, type Theme } from "../../lib/catalog";
import { getThemeId } from "../../features/storefront/config/defaults";

import { StorePreview } from "./store-preview";
import { Products } from "./products";
import { Orders } from "../../features/orders";
import { Customers } from "../../features/customers";
import { CatalogFinance } from "../../features/billing-reports/catalog-finance";
import { SalesReport } from "../../features/billing-reports";
import { Inventory } from "./inventory";
import { Categories } from "./categories";
import { CatalogImport } from "./catalog-import";
import { Appearance } from "./appearance";
import { MerchantSettings, SalesSettings } from "./settings";
import { MerchantIntegrations } from "../../features/commerce/merchant-integrations";
import { MarketplaceWorkspace } from "../../features/marketplace/merchant-workspace";
import { MerchantShipping } from "../../features/storefront-checkout/merchant-shipping";
import { merchantOrdersWindow, useMerchantOrders } from "./use-merchant-orders";
import { useShopEditorModel } from "./use-shop-editor-model";
import { withLayoutSettingsPatch } from "./layout-settings-patch";
import { DomainSettings } from "../../features/custom-domain/domain-settings";
import { BasicStoreSetup } from "../../features/store-setup";

export type Shop = { id: string; slug: string; draft: Partial<Theme>; onboarding_step: number; suspended_at: string | null; sales_mode?: SalesMode };

export function ShopEditor({ db, store, section, newProduct, subscriptionActive, onSaved }: {
  db: SupabaseClient; store: Shop; section: Section; newProduct: boolean; subscriptionActive: boolean;
  onSaved: (theme: Theme, step: number) => void;
}) {
  const {creatingProduct,navigate,theme,setTheme,editRevision,hasUnsavedChanges,savingStep,salesMode,step,
    panelOpen,products,categoryProducts,categories,hasCategoryData,categoryState,productCountsReady,dataReady,limits,loadFailed,status,setStatus,showSuccess,
    removeCategory,updateTheme,catalog,refresh,refreshCategories,saveTheme,publish}=useShopEditorModel({
      db,store,section,newProduct,subscriptionActive,onSaved,
    });
  const { orders, needsOrders, ordersLoading, ordersFailed, refreshOrders } =
    useMerchantOrders(db, store.id, section, panelOpen, products);
  const onOverview = panelOpen && section === "visao-geral";
  const overview = useMerchantOverview(db, store.id, onOverview);
  const waitsForWorkspace = (section === "produtos" && (creatingProduct || step < 7)) ||
    section === "compras" || section === "estoque";
  const needsCategories = section === "categorias" || section === "produtos";
  return <PrivatePreviewProvider db={db} shop={store.id}>
    <p className="merchant-feedback" role="status">{status}</p>
    {panelOpen && section !== "previa" && section !== "loja-frete" && section !== "loja-integracoes" && section !== "dominio" && section !== "pedidos" && section !== "catalogo-pedidos" && section !== "loja-pedidos" && section !== "compras" && section !== "faturamento" && section !== "contas-pagar" && section !== "catalogo-config" && section !== "loja-config" && section !== "estoque" && section !== "importar" && section !== "categorias" && section !== "clientes" && section !== "visao-geral" && section !== "produtos" && section !== "configuracao" && section !== "layout-premium" && section !== "configurar-loja" && section !== "ia" && section !== "marketing" && <h1 className="pt-merchant-page-title">{sections.find(item => item.id === section)?.label}</h1>}
    {panelOpen && waitsForWorkspace && (!dataReady || (needsCategories && !hasCategoryData && categoryState === "loading")) && <UiIsland><Card><Skeleton label="Carregando dados da loja"/></Card></UiIsland>}
    {panelOpen && (waitsForWorkspace || section === "produtos") && loadFailed && <UiIsland><Card><div role="alert"><p>Não foi possível carregar todos os dados da loja.</p>
      <ActionButton type="button" onClick={() => void refresh()}>Tentar novamente</ActionButton></div></Card></UiIsland>}
    {panelOpen && needsCategories && categoryState === "error" && <UiIsland><Card><div role="alert">
      <p>Não foi possível carregar as categorias.</p>
      <ActionButton type="button" variant="secondary" onClick={() => void refreshCategories()}>Tentar novamente</ActionButton>
    </div></Card></UiIsland>}
    {panelOpen && needsOrders && ordersFailed && <UiIsland><Card><div role="alert">
      <p>Não foi possível carregar os pedidos.</p>
      <ActionButton type="button" variant="secondary" onClick={() => void refreshOrders()}>Tentar novamente</ActionButton>
    </div></Card></UiIsland>}
    {panelOpen && needsOrders && !ordersLoading && !ordersFailed && orders.length >= merchantOrdersWindow &&
      <UiIsland><InlineStatus>Dados de pedidos referentes aos últimos {merchantOrdersWindow} pedidos.</InlineStatus></UiIsland>}
    {onOverview && overview.failed && <OverviewError retry={overview.retry}/>}
    {onOverview && !overview.summary && !overview.failed && <OverviewLoading/>}
    {onOverview && overview.summary && <Overview summary={overview.summary} slug={store.slug} published={step === 7} storeName={store.draft?.name || store.slug} />}
    {panelOpen && section === "configurar-loja" && <BasicStoreSetup key={salesMode} db={db} catalog={catalog} published={step===7} saving={savingStep} save={async next=>Boolean(await saveTheme(Math.max(6,step),next))} publish={publish}/>}
    {panelOpen && section === "configuracao" && <MerchantSettings db={db} catalog={catalog} categories={categories} refresh={refresh}
      publish={publish} save={()=>saveTheme(Math.max(6,step))} dirty={hasUnsavedChanges} loading={!dataReady&&!loadFailed} loadFailed={loadFailed} revision={editRevision} saving={savingStep} update={updateTheme}
      updateLayout={(layout, patch) => setTheme(current => withLayoutSettingsPatch(current, layout, patch))} />}
    {panelOpen && section === "layout-premium" && <Appearance premiumOnly db={db} catalog={catalog} categories={categories} refresh={refresh}
      publish={publish} save={()=>saveTheme(Math.max(6,step))} dirty={hasUnsavedChanges} loading={!loadFailed&&categoryState!=="error"&&(!dataReady||categoryState==="loading")} loadFailed={loadFailed||categoryState==="error"} revision={editRevision} saving={savingStep} update={updateTheme}
      updateLayout={(layout, patch) => setTheme(current => withLayoutSettingsPatch(current, layout, patch))} />}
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
    {panelOpen && section === "dominio" && <DomainSettings db={db} />}
    {panelOpen && section === "previa" && <StorePreview catalog={catalog} />}
    {panelOpen && section === "produtos" && (!creatingProduct || (!!limits && hasCategoryData)) && <>
      <Products key={creatingProduct ? "new" : "list"} startNew={creatingProduct}
        onCloseNew={() => void navigate({ search: { secao: "produtos", novo: undefined }, replace: true })}
        db={db} shop={store.id} categories={categories} editorReady={hasCategoryData && !!limits} limits={limits} refresh={refresh} notify={showSuccess} />
      {step < 7 && !creatingProduct && <UiIsland><Card title="Publicação da vitrine">
        <InlineStatus>{products.some(product => product.visible) ? "Sua vitrine pode ser publicada." : "Cadastre um produto visível para publicar sua vitrine."}</InlineStatus>
        <ActionButton type="button" variant="primary" disabled={savingStep || !dataReady || loadFailed || !products.some(product => product.visible)} onClick={() => void publish()}>
          {savingStep ? "Publicando…" : "Publicar minha vitrine"}
        </ActionButton>
      </Card></UiIsland>}
    </>}
    {panelOpen && section === "categorias" && !hasCategoryData && categoryState === "loading" &&
      <UiIsland><Card><Skeleton label="Carregando categorias"/></Card></UiIsland>}
    {panelOpen && section === "categorias" && hasCategoryData &&
      <Categories removeCategory={removeCategory} db={db} shop={store.id} categories={categories}
        products={categoryProducts ?? []} productCountsReady={productCountsReady} refresh={refreshCategories} notify={showSuccess} />}
    {panelOpen && section === "compras" && dataReady && !loadFailed && <Purchases db={db} shop={store.id} products={products} refresh={()=>refresh(true)} />}
    {panelOpen && section === "marketing" && (salesMode==="storefront"?<Marketing db={db} shop={store.id} storefrontHref={"/loja/"+encodeURIComponent(store.slug)} />:<ModeNotice/>)}
    {panelOpen && section === "catalogo-config" && <SalesSettings catalog={catalog} mode="catalog" revision={editRevision} update={updateTheme} publish={publish} saving={savingStep}/>}
    {panelOpen && section === "loja-config" && (salesMode==="storefront"?<SalesSettings db={db} catalog={catalog} mode="storefront" revision={editRevision} update={updateTheme} publish={publish} saving={savingStep}/>:<ModeNotice/>)}
    {panelOpen && section === "loja-integracoes" && (salesMode==="storefront"?<MerchantIntegrations db={db} storeId={store.id}/>:<ModeNotice/>)}
    {panelOpen && section === "marketplaces" && (salesMode==="storefront"?<MarketplaceWorkspace key={store.id} db={db} storeId={store.id} products={dataReady&&!loadFailed?products:null}/>:<ModeNotice/>)}
    {panelOpen && section === "loja-frete" && (salesMode==="storefront"?<MerchantShipping db={db} catalog={catalog} update={values=>{const persisted={...theme,...values};setTheme(persisted);onSaved(persisted,7);}}/>:<ModeNotice/>)}
    {panelOpen && section === "contas-pagar" && <CatalogFinance db={db} shop={store.id}/>}
    {panelOpen && section === "importar" && !limits && (!dataReady ?
      <UiIsland><Card><Skeleton label="Carregando limites de importação"/></Card></UiIsland> : <UiIsland><Card><div role="alert">
        <p>Não foi possível carregar os limites de importação.</p>
        <ActionButton type="button" variant="secondary" onClick={() => void refresh()}>Tentar novamente</ActionButton>
      </div></Card></UiIsland>)}
    {panelOpen && section === "importar" && limits && <CatalogImport db={db} shop={store.id} limits={limits} refresh={refresh} />}
    {panelOpen && section === "estoque" && dataReady && !loadFailed && <Inventory db={db} shop={store.id} products={products} refresh={()=>refresh(true)} notify={showSuccess} />}
    {panelOpen && section === "clientes" && <Customers db={db} shop={store.id} orders={orders} />}
    {panelOpen && section === "faturamento" && (salesMode==="catalog"?<CatalogFinance db={db} shop={store.id}/>:<SalesReport db={db} shop={store.id}/>)}
    {panelOpen && !ordersFailed && (section === "pedidos" || section === "catalogo-pedidos" || section === "loja-pedidos") &&
      <Orders key={section} db={db} shop={store.id} orders={section==="catalogo-pedidos"?orders.filter(o=>o.channel==="whatsapp"):section==="loja-pedidos"?orders.filter(o=>o.channel==="online"):orders} loading={ordersLoading} refresh={refreshOrders} notify={showSuccess} />}
  </PrivatePreviewProvider>;
}

function ModeNotice(){return <UiIsland><State kind="empty" title="Recurso da loja virtual" description="O pagamento online e o frete integrado estão disponíveis na loja virtual."/></UiIsland>;}
