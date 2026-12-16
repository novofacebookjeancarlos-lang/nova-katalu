import { useActionRevision } from "../../ui/vitrina/primitives";
import { useActionNotification } from "../../ui/vitrina/action-feedback";
import { userErrorMessage } from "../../lib/user-errors";
import { validTikTok } from "../../features/storefront/config/footer";
import { getThemeId } from "../../features/storefront/config/defaults";
import { useCallback, useEffect, useRef, useState, type SetStateAction } from "react";
import { useNavigate } from "@tanstack/react-router";
import type { SupabaseClient } from "@supabase/supabase-js";
import { defaultTheme, type Catalog, type SalesMode, type Theme } from "../../lib/catalog";
import { readWorkspace } from "./workspace-read";
import { loadMerchantProducts } from "./load-products";
import { isMerchantLimits, type MerchantLimits } from "../../features/platform-subscription/merchant-limits";
import type { Category, MerchantProduct } from "./types";
import type { Section } from "./navigation";
import type { Shop } from "./shop-editor";
import { isEditedThemePersisted, isPublishedThemeVerified } from "./published-theme-verification";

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



const emptyCategories: Category[] = [];
type CategoryProduct = Pick<MerchantProduct,"id"|"category_id"|"photos"> & {
  variants: Pick<MerchantProduct["variants"][number],"photo">[];
};

export function useShopEditorModel({db,store,section,newProduct,subscriptionActive,onSaved}:{
  db:SupabaseClient;store:Shop;section:Section;newProduct:boolean;subscriptionActive:boolean;
  onSaved:(theme:Theme,step:number)=>void;
}) {
  const creatingProduct = section === "produtos" && newProduct;
  const navigate = useNavigate({ from: "/painel" });
  const [theme, setTheme] = useState<Theme>({ ...defaultTheme, name: "", segment: "", ...store.draft, layoutId: getThemeId(store.draft?.layoutId) });
  const publishInFlight=useRef(false);
  const saveInFlight=useRef(false);
  const savedDraftRef=useRef<Partial<Theme>>(store.draft);
  const savedRevisionRef=useRef<number|null>(null);
  const [savingStep, setSavingStep] = useState(false);
  const [salesMode, setSalesMode] = useState<SalesMode>(store.sales_mode ?? "catalog");
  const step = Math.max(2, store.onboarding_step);
  const panelOpen = subscriptionActive;
  const [products, setProducts] = useState<MerchantProduct[]>([]);
  const [loadedCategories, setCategories] = useState<Category[]>();
  const categories = loadedCategories ?? emptyCategories;
  const hasCategoryData = loadedCategories !== undefined;
  const [categoryState, setCategoryState] = useState<"loading" | "ready" | "error">("loading");
  const [categoryProducts, setCategoryProducts] = useState<CategoryProduct[]>();
  const productCountsReady = categoryProducts !== undefined;
  const [dataReady, setDataReady] = useState(false);
  const [limits,setLimits]=useState<MerchantLimits>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [status, setStatus] = useState("");
  const toast=useActionNotification();
  function showSuccess(message:string){setStatus(message);toast("success",message);}
  function showError(message:string){setStatus(message);toast("error",message);}
  const {revision:editRevision,markEdited}=useActionRevision();
  const [savedEditRevision,setSavedEditRevision]=useState(editRevision);
  const hasUnsavedChanges=savedEditRevision!==editRevision;
  const editTheme=(next:SetStateAction<Theme>)=>{markEdited();setTheme(next);};
  const updateTheme=(values:Partial<Theme>)=>editTheme(current=>({...current,...values}));
  const catalog: Catalog = { id: store.id, slug: store.slug, sales_mode: salesMode, theme, categoryPhotos:Object.fromEntries(categories.flatMap(c=>c.photo?[[c.name,c.photo] as const]:[])), products: products.filter(product => product.visible).map(product=>({...product,category:categories.find(item=>item.id===product.category_id)?.name??null,subcategory:categories.find(item=>item.id===product.category_id)?.subcategories?.find(item=>item.id===product.subcategory_id)?.name??null})), subcategories:categories.flatMap(item=>(item.subcategories??[]).filter(sub=>products.some(product=>product.visible&&product.subcategory_id===sub.id&&(theme.settings?.showSoldOut!==false||product.variants.some(variant=>variant.stock>0)))).map(sub=>({id:sub.id,name:sub.name,category:item.name}))) };
  const latestCategoryLoad = useRef(0);
  const refreshCategories = useCallback(async () => {
    const request = ++latestCategoryLoad.current;
    setCategoryState("loading");
    try {
      const { data, error } = await readWorkspace(signal => db.from("categories").select("id,name,photo,subcategories(id,name,category_id)")
        .eq("store_id", store.id).abortSignal(signal));
      if (request !== latestCategoryLoad.current) return false;
      if (error) {
        setCategoryState("error");
        return false;
      }
      setCategories(data ?? []);
      setCategoryState("ready");
      return true;
    } catch {
      if (request === latestCategoryLoad.current) setCategoryState("error");
      return false;
    }
  }, [db, store.id]);

  const needsFullCatalog = section === "compras" || section === "estoque" ||
    section === "previa" || section === "pedidos" || section === "loja-pedidos" || section === "catalogo-pedidos" || section === "ia" || section === "marketplaces" ||
    section === "configuracao" || (section === "produtos" && step < 7);
  const needsCategoryProducts = section === "categorias";
  const latestCategoryProducts = useRef(0);
  useEffect(() => {
    if (!panelOpen || !needsCategoryProducts) return;
    const request = ++latestCategoryProducts.current;
    setCategoryProducts(undefined);
    void readWorkspace(async signal => {
      const entries: CategoryProduct[] = [];
      for (let offset = 0; ; offset += 250) {
        const { data, error } = await db.from("products")
          .select("id,category_id,photos,variants(photo)")
          .eq("store_id", store.id).not("category_id", "is", null)
          .not("variants.photo", "is", null)
          .limit(1, { referencedTable: "variants" })
          .order("id").range(offset, offset + 249).abortSignal(signal);
        if (error || signal.aborted) throw error ?? signal.reason;
        entries.push(...(data ?? []));
        if (!data || data.length < 250) return entries;
      }
    }).then(entries => {
      if (request !== latestCategoryProducts.current) return;
      setCategoryProducts(entries);
    }).catch(() => {});
    return () => { latestCategoryProducts.current++; };
  }, [db, store.id, panelOpen, needsCategoryProducts]);
  const needsLimits = section === "produtos" || section === "importar";
  const needsCategories = needsCategoryProducts || section === "produtos" || section === "previa" || section === "configuracao";
  const latestLoad = useRef(0);
  const refresh = useCallback(async (preserveWorkspace = false) => {
    const request = ++latestLoad.current;
    // A confirmed or ambiguous write must not unmount the originating form.
    // The next route's initial load still uses the full loading/error boundary.
    if(!preserveWorkspace){setDataReady(false);setLoadFailed(false);}
    const reportFailure=(failed:boolean)=>{
      if(!preserveWorkspace)setLoadFailed(failed);
      else if(failed)toast("error","Não foi possível atualizar os saldos. Confira os dados antes de iniciar outra operação.");
    };
    const categoryLoad = needsCategories ? refreshCategories() : undefined;
    const loadProducts = async () => {
      const result = await readWorkspace(signal => loadMerchantProducts(db, store.id, signal, section === "estoque" ? 500 : 100));
      if (request === latestLoad.current && !result.error) {
        setProducts(result.data ?? []);
      }
      return result;
    };
    const loadLimits = async () => {
      const result = await readWorkspace(signal => db.rpc("merchant_plan_limits", { shop: store.id }).abortSignal(signal));
      if (request === latestLoad.current) {
        setLimits(isMerchantLimits(result.data) ? result.data : undefined);
      }
      return result;
    };
    try {
      const [productsResult, limitsResult] = await Promise.all([needsFullCatalog ? loadProducts() : undefined, needsLimits ? loadLimits() : undefined]);
      if (request !== latestLoad.current) return;
      reportFailure(Boolean(productsResult?.error ?? limitsResult?.error) || (needsLimits && !isMerchantLimits(limitsResult?.data)));
    } catch {
      if (request === latestLoad.current) reportFailure(true);
    } finally {
      if (request === latestLoad.current) setDataReady(true);
    }
    await categoryLoad;
  }, [db, store.id, refreshCategories, needsFullCatalog, needsLimits, needsCategories, toast]);
  const usesWorkspaceData = section !== "visao-geral";
  useEffect(() => { if (panelOpen && usesWorkspaceData) void refresh(); }, [panelOpen, usesWorkspaceData, refresh]);

  async function saveTheme(next:number,nextTheme:Theme=theme,notifySuccess=true):Promise<boolean>{
    if(saveInFlight.current)return false;
    const link=nextTheme.settings?.footer?.social?.tiktok;
    if(!validTikTok(link)&&link!==savedDraftRef.current.settings?.footer?.social?.tiktok){
      showError("Confira o link do TikTok em Dados e contatos.");return false;
    }
    saveInFlight.current=true;setSavingStep(true);setStatus("");
    try{
      const expected=savedDraftRef.current;
      const patch=editableThemePatch(expected,nextTheme);
      const {data,error}=await db.rpc("save_store_theme_patch",{
        p_store:store.id,p_expected:expected,p_patch:patch,p_onboarding:next,
      });
      if(error||!data||typeof data!=="object"||!data.draft||
        !Number.isSafeInteger(Number(data.revision))){
        if(error?.message?.includes("STORE_CONCURRENT_EDIT"))
          showError("As informações foram alteradas desde a última leitura. Suas edições continuam aqui; copie os campos editados antes de atualizar a página.");
        else if(error?.message?.includes("STORE_SESSION_INVALID"))
          showError("Sua sessão foi encerrada. Entre novamente para salvar.");
        else showError(userErrorMessage(error,"Não foi possível confirmar o salvamento."));
        return false;
      }
      const persisted=data.draft as Partial<Theme>;
      if(!isEditedThemePersisted(nextTheme,persisted)){
        showError("O banco não preservou o layout ou as imagens escolhidas. A publicação foi interrompida; confira os campos e tente novamente.");
        return false;
      }
      const revision=Number(data.revision);
      savedDraftRef.current=persisted;
      savedRevisionRef.current=revision;
      setSavedEditRevision(editRevision);
      const freshTheme={...defaultTheme,...persisted,layoutId:getThemeId(persisted.layoutId)};
      setTheme(freshTheme);
      onSaved(freshTheme,next);
      if(notifySuccess)showSuccess("Configuração salva e confirmada.");
      return true;
    }catch{
      showError("Não foi possível salvar a alteração. Confira sua conexão.");
      return false;
    }finally{saveInFlight.current=false;setSavingStep(false);}
  }

  async function publish():Promise<boolean>{
    if(publishInFlight.current||saveInFlight.current)return false;
    publishInFlight.current=true;
    setStatus("");
    try{
      if(!await saveTheme(Math.max(6,step),theme,false))return false;
      setSavingStep(true);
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
      // Confirm the actual published row, not just the RPC acknowledgement.
      // This applies to every merchant and prevents reporting success if a
      // trigger or another publishing path retained a different layout/banner.
      const {data:confirmed,error:verifyError}=await db.from("stores")
        .select("published").eq("id",store.id).single();
      const publishedTheme=(confirmed?.published ?? null) as Partial<Theme>|null;
      if(verifyError||!isPublishedThemeVerified(publishedTheme,savedDraftRef.current)){
        showError("A publicação não foi confirmada: o layout ou as imagens não correspondem ao que foi salvo. Atualize a página e tente novamente.");
        return false;
      }
      onSaved({...defaultTheme,...publishedTheme,layoutId:getThemeId(publishedTheme!.layoutId)},7);
      showSuccess("Vitrine publicada e confirmada.");
      return true;
    }catch{
      showError("Não foi possível publicar a loja. Tente novamente.");
      return false;
    }finally{publishInFlight.current=false;setSavingStep(false);}
  }

  return {creatingProduct,navigate,theme,setTheme:editTheme,editRevision,hasUnsavedChanges,savingStep,salesMode,step,
    panelOpen,products,categoryProducts,categories,hasCategoryData,categoryState,productCountsReady,dataReady,limits,loadFailed,status,setStatus,showSuccess,
    removeCategory:(id:string)=>setCategories(items=>items?.filter(item=>item.id!==id)),
    updateTheme,catalog,refresh,refreshCategories,saveTheme,publish};
}
