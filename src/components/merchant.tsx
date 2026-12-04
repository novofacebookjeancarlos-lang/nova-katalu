import { ActionFeedback } from "../ui/vitrina/action-feedback";
import { userErrorMessage } from "../lib/user-errors";
import { publicStoreDomain, storeAddress } from "../lib/host-routing";
import { useCallback, useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ExternalLink, Store } from "lucide-react";
import { Navigate } from "@tanstack/react-router";
import { LoadingState } from "../ui/vitrina/dashboard";
import { Workspace, type Section } from "./merchant/navigation";
import { ShopEditor, type Shop } from "./merchant/shop-editor";
import { UpgradeMarketplace } from "../features/platform-subscription/upgrade-marketplace";
import type { UpgradeKind } from "../features/platform-subscription/upgrade-policy";


type Subscription = { store_id: string; status: string; paid_until: string | null };
export function Merchant({ db, user, section, newProduct, upgrade }: { db: SupabaseClient; user: string; section: Section; newProduct: boolean; upgrade?: UpgradeKind }) {
  const [loading, setLoading] = useState(true);
  const [stores, setStores] = useState<Shop[]>([]);
  const [, setSubscriptions] = useState<Subscription[]>([]);
  const [accountBlocked,setAccountBlocked]=useState(false);
  const [message, setMessage] = useState("");
  const [paidAccess, setPaidAccess] = useState(false);
  const load = useCallback(async () => {
    const guard=await db.rpc("control_account_allowed");
    if(guard.data===false&&!guard.error){setAccountBlocked(true);setLoading(false);return;}
    setAccountBlocked(false);
    const [shopList, billing] = await Promise.all([db.from("stores").select("id,slug,draft,onboarding_step,suspended_at,sales_mode").eq("owner_id", user).order("slug"), db.from("subscriptions").select("store_id,status,paid_until").eq("kind","plan")]);
    // A confirmação de pagamento é verificada no Postgres protegido, nunca
    // inferida de um status no navegador ou de uma URL do Asaas.
    const firstStore = shopList.data?.[0];
    let entitled = false;
    let accessError: string | null = null;
    if (firstStore && !shopList.error) {
      const grant = await db.rpc("merchant_paid_access", { shop: firstStore.id });
      entitled = !grant.error && grant.data === true;
      accessError = grant.error ? userErrorMessage(grant.error, "Não foi possível verificar o acesso à sua loja. Tente novamente.") : null;
    }
    setPaidAccess(entitled);
    setStores(shopList.data ?? []); setSubscriptions(billing.data ?? []);
    if (accessError) setMessage("Não foi possível confirmar a assinatura com o servidor.");
    if (shopList.error ?? billing.error) setMessage(userErrorMessage(shopList.error ?? billing.error, "Não foi possível carregar os dados da loja. Atualize a página e tente novamente."));
    setLoading(false);
  }, [db, user]);
  useEffect(() => { void load(); }, [load]);
  const store = stores[0];
  const active = !store?.suspended_at && paidAccess;
  const ready = active && (store?.onboarding_step ?? 0) >= 6;
  // O rascunho do catálogo é configurado antes da assinatura. Publicação
  // continua condicionada ao pagamento confirmado no banco.
  const preparing = !!store && !store.suspended_at && store.onboarding_step <= 6;
  const currentSection = ready ? section : "visao-geral";
  const storefrontHref = ready && store?.onboarding_step === 7
    ? storeAddress(store.slug, import.meta.env.VITE_USELINK_BASE_DOMAIN?.trim() || publicStoreDomain)
    : undefined;

  useEffect(() => {
    if(accountBlocked||!store||store.suspended_at||store.onboarding_step<6)return;
    // Assinatura é ativada pelo webhook. O painel só consulta o estado,
    // nunca libera por clique ou por resposta do browser de pagamento.
    const refreshOnReturn = () => { if (!document.hidden) void load(); };
    const timer = window.setInterval(refreshOnReturn, active ? 60_000 : 10_000);
    document.addEventListener("visibilitychange", refreshOnReturn);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshOnReturn);
    };
  }, [store?.id, store?.onboarding_step, store?.suspended_at, active, load,accountBlocked]);

  if(accountBlocked)return <Workspace section="visao-geral" ready={false} mode="catalog" signOut={()=>void db.auth.signOut()}><section className="card"><h1>Acesso bloqueado</h1><p>Fale com o suporte para regularizar e liberar sua conta.</p><a className="button" href="/checkout">Consultar mensalidade</a></section></Workspace>;
  if (!loading && !store && !message) return <Navigate to="/onboarding" replace />;

  const showUpgrades = ready && currentSection === "upgrades";
  const showAIWorkspace = ready && currentSection === "ia";

  return <Workspace section={currentSection} ready={ready} mode={store?.sales_mode??"catalog"} storefrontHref={storefrontHref} onboardingStep={!ready && store && !store.suspended_at ? store.onboarding_step : undefined} signOut={() => void db.auth.signOut()}>
    {!showAIWorkspace && <header className="merchant-topbar">
      <div className="merchant-identity">
        <span className="merchant-store-avatar"><Store aria-hidden="true" /></span>
        <div><small>{store?.sales_mode==="storefront"?"Minha loja virtual":"Meu catálogo"}</small><strong>{store?.draft?.name || store?.slug || "Minha loja"}</strong></div>
      </div>
      <div className="row">
        {storefrontHref && <a className="kat-outline" href={storefrontHref} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} aria-hidden="true" /> Abrir vitrine</a>}
      </div>
    </header>}
    <div className={showAIWorkspace ? "merchant-ai-page" : "merchant-content-inner"}>
      {loading ? <LoadingState label="Carregando lojas"/> : <>
        {showUpgrades ? <UpgradeMarketplace db={db} selected={upgrade} /> : (active || preparing) && store ? <ShopEditor key={store.id} db={db} store={store} section={currentSection} newProduct={newProduct} subscriptionActive={!!active} onSaved={(draft, onboarding_step) => {
          setStores(current => current.map(item => item.id === store.id ? { ...item, draft, onboarding_step } : item));
        }} /> :
          <section className="card">
            <h1>{store ? "Finalize sua assinatura" : "Seu catálogo ainda não foi criado"}</h1>
            {store && <><p>{store.suspended_at ? "Esta loja está suspensa." : "Pré-configuração salva. Assim que o pagamento for confirmado, seu painel será liberado automaticamente."}</p>
              <div className="row"><a className="button" href="/checkout">Ver assinatura</a>
                <button className="kat-outline" onClick={() => void load()}>Atualizar situação</button></div></>}
            {!store && <a className="button" href="/onboarding">Configurar meu catálogo</a>}
          </section>}
      </>}
      <ActionFeedback kind="error" className="merchant-feedback" message={message}/>
    </div>
  </Workspace>;
}
