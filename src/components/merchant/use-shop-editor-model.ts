import { useActionNotification } from "../../ui/vitrina/action-feedback";
import { userErrorMessage } from "../../lib/user-errors";
import { variantPhotoIndex } from "../../lib/product-photo";
import { getThemeId, selectableThemeId } from "../../features/storefront/config/defaults";
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import type { SupabaseClient } from "@supabase/supabase-js";
import { defaultTheme, type Catalog, type SalesMode, type Theme } from "../../lib/catalog";
import { loadMerchantProducts } from "./load-products";
import { isMerchantLimits, type MerchantLimits } from "../../features/platform-subscription/merchant-limits";
import type { Order } from "../../features/orders";
import type { Category, MerchantProduct } from "./types";
import type { Section } from "./navigation";
import type { Shop } from "./shop-editor";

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



export function useShopEditorModel({db,store,section,newProduct,subscriptionActive,onSaved}:{
  db:SupabaseClient;store:Shop;section:Section;newProduct:boolean;subscriptionActive:boolean;
  onSaved:(theme:Theme,step:number)=>void;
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

  return {creatingProduct,navigate,theme,setTheme,savingStep,salesMode,savingMode,step,
    panelOpen,products,orders,categories,dataReady,limits,loadFailed,status,setStatus,showSuccess,
    updateTheme,catalog,refresh,chooseMode,saveTheme,publish};
}
