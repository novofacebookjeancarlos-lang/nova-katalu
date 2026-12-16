import { getLifetimeSelection } from "../features/commercial-ui/client";
import { userErrorMessage } from "../lib/user-errors";
import { publicStoreDomain, storeAddress, provisionalStoreSlug } from "../lib/host-routing";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ExternalLink, LockKeyhole, RefreshCw, Store } from "lucide-react";
import { Navigate } from "@tanstack/react-router";
import { AdminLoading } from "../ui/patterns/layout";
import { sectionLabel } from "./merchant/navigation-model";
import { OverviewLoading } from "./merchant/overview";
import { Workspace, type Section } from "./merchant/navigation";
import { readWorkspace } from "./merchant/workspace-read";
import { ShopEditor, type Shop } from "./merchant/shop-editor";
import type { UpgradeKind } from "../features/platform-subscription/upgrade-policy";



/** Shared visual presentation for restricted merchant states; no access decision here. */
function MerchantStatusCard({ title, description, icon, children }: {
  title: string;
  description?: string;
  icon: ReactNode;
  children: ReactNode;
}) {
  return <section className="merchant-status-card" aria-labelledby="merchant-status-title">
    <span className="merchant-status-icon" aria-hidden="true">{icon}</span>
    <div className="merchant-status-copy">
      <h1 id="merchant-status-title">{title}</h1>
      {description && <p>{description}</p>}
    </div>
    <div className="merchant-status-actions">{children}</div>
  </section>;
}

export function Merchant({ db, user, section, newProduct, upgrade }: { db: SupabaseClient; user: string; section: Section; newProduct: boolean; upgrade?: UpgradeKind }) {
  const [loading, setLoading] = useState(true);
  const [stores, setStores] = useState<Shop[]>([]);
  const [accountBlocked,setAccountBlocked]=useState(false);
  const [message, setMessage] = useState("");
  const [paidAccess, setPaidAccess] = useState(false);
  const [selectionRequired,setSelectionRequired]=useState(false);
  const checkingAccess = useRef(false);
  const load = useCallback(async () => {
    if (checkingAccess.current) return;
    checkingAccess.current = true;
    setMessage("");
    try {
      const guard=await readWorkspace(signal => db.rpc("control_account_allowed").abortSignal(signal));
      if (guard.error) throw guard.error;
      if(guard.data===false&&!guard.error){setAccountBlocked(true);return;}
      setAccountBlocked(false);
      const shopList = await readWorkspace(signal => db.from("stores").select("id,slug,draft,onboarding_step,suspended_at,sales_mode").eq("owner_id", user).limit(1).abortSignal(signal));
      // A confirmação de pagamento é verificada no Postgres protegido, nunca
      // inferida de um status no navegador ou de uma URL do Asaas.
      if (shopList.error) throw shopList.error;
      const firstStore = shopList.data?.[0];
      let entitled = false;

      if (firstStore) {
        const grant = await readWorkspace(signal => db.rpc("merchant_paid_access", { shop: firstStore.id }).abortSignal(signal));
        if (grant.error) throw grant.error;
        entitled = grant.data === true;
      }
      setSelectionRequired(false);
      if(firstStore&&!entitled&&!firstStore.suspended_at&&!provisionalStoreSlug(firstStore.slug,user)){
        try{setSelectionRequired((await getLifetimeSelection(db)).required);}
        catch{setMessage("Não foi possível verificar sua solicitação de plano.");}
      }
      setPaidAccess(entitled);
      setStores(shopList.data ?? []);
    } catch (error) {
      setMessage(userErrorMessage(error, "Não foi possível carregar os dados da loja."));
    } finally {
      checkingAccess.current = false;
      setLoading(false);
    }
  }, [db, user]);
  useEffect(() => { void load(); }, [load]);
  const store = stores[0];
  const active = !store?.suspended_at && paidAccess;
  const ready = active;
  const currentSection = ready || loading ? section : "visao-geral";
  const storefrontHref = ready && store?.onboarding_step === 7
    ? storeAddress(store.slug, import.meta.env.VITE_USELINK_BASE_DOMAIN?.trim() || publicStoreDomain)
    : undefined;

  useEffect(() => {
    if(accountBlocked||!store||store.suspended_at)return;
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

  if(accountBlocked)return <Workspace section="visao-geral" ready={false} mode="catalog" signOut={()=>void db.auth.signOut()}><MerchantStatusCard title="Acesso bloqueado" description="Fale com o suporte para regularizar e liberar sua conta." icon={<LockKeyhole size={23}/>}>{null}</MerchantStatusCard></Workspace>;
  if (!loading && !message && (!store || (!store.suspended_at && (provisionalStoreSlug(store.slug,user)||selectionRequired)))) return <Navigate to="/onboarding" replace />;

  const showAIWorkspace = ready && currentSection === "ia";

  return <Workspace section={currentSection} ready={ready} mode={store?.sales_mode??"catalog"} storefrontHref={storefrontHref} signOut={() => void db.auth.signOut()} accountIdentity={!showAIWorkspace&&<div className="merchant-identity pt-shell-identity" data-shell-store-identity><span className="pt-shell-identity-icon"><Store className="pt-shell-icon" aria-hidden="true" /></span><div className="pt-shell-identity-copy"><small className="pt-shell-identity-label">{store?.sales_mode==="storefront"?"Minha loja virtual":"Meu catálogo"}</small><strong className="pt-shell-identity-name">{store?.draft?.name || store?.slug || "Minha loja"}</strong>{active&&<small className="pt-shell-identity-label">Licença ativa</small>}</div></div>} headerContent={!showAIWorkspace&&storefrontHref&&<a className="pt-shell-header-link" data-shell-store-link href={storefrontHref} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} aria-hidden="true"/> Abrir vitrine</a>}>
    <div data-workspace-loading={loading} className={showAIWorkspace ? "merchant-ai-page" : ready&&currentSection==="visao-geral" ? "merchant-content-inner sc-dashboard-frame" : "merchant-content-inner"}>
      {loading ? (currentSection==="visao-geral"?<OverviewLoading/>:<AdminLoading title={currentSection==="configuracao"?"Aparência":sectionLabel(currentSection,store?.sales_mode??"catalog")} label="Carregando dados da loja"/>) : <>
        {active && store ? <ShopEditor key={store.id} db={db} store={store} section={currentSection} newProduct={newProduct} subscriptionActive={!!active} onSaved={(draft, onboarding_step) => {
          setStores(current => current.map(item => item.id === store.id ? { ...item, draft, onboarding_step } : item));
        }} /> : message ? null :
          <MerchantStatusCard
            title={store?.suspended_at ? "Loja suspensa" : store ? "Licença pendente" : "Seu catálogo ainda não foi criado"}
            description={store ? (store.suspended_at ? "Esta loja está suspensa." : "Sua loja está cadastrada e aguarda a liberação manual da licença. Assim que a equipe da Katálu aprovar, seu painel será desbloqueado.") : undefined}
            icon={<LockKeyhole size={23}/>}
          >
            {store && <>
              <button type="button" className="merchant-status-secondary" onClick={() => void load()}><RefreshCw size={16} aria-hidden="true"/> Atualizar situação</button>
            </>}
          </MerchantStatusCard>}
      </>}
      {message && <div className="merchant-feedback" role="alert">
        <p>{message}</p>
        <button type="button" onClick={() => void load()}>Tentar novamente</button>
      </div>}
    </div>
  </Workspace>;
}
