import { apiError, UserError, userErrorMessage } from "../../lib/user-errors";
import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Settings, Headset, UsersRound, UserRoundCog, CalendarClock, Activity, LogOut, CreditCard, BarChart3, LayoutDashboard, Palette, ShieldCheck, Sparkles, Store as StoreIcon } from "lucide-react";
import { useSession } from "../../lib/session";
import { BrandLink } from "../../components/brand-link";
import { loadControlData, setSuspension, type ControlData, type Store } from "./repository";
import { StoreRegistry } from "./stores";
import { History, Overview } from "./views";
import { DesignSystem } from "./design-system";
import { ControlLogin } from "./login";
import {ControlAccessShell} from "./access-shell";
import {RippleButton} from "../../ui/vitrina/motion/ripple-button";
import { ControlMfa } from "./mfa";
import { PlatformInsights } from "./insights";
import { CanonicalFinancePending } from "./store-contract";
import { AIControl } from "../merchant-ai/control";
import { Accounts } from "./accounts";
import { CommercialControl } from "./commercial-control";
import { OperationsConsole } from "./operations-console";
import { AccountAudit } from "./account-audit";
import { StoreDetail } from "./store-detail";
import "./control.css";
import "./reports.css";
import { LoadingState } from "../../ui/vitrina/dashboard";
import { AdminShell, MobileTabLabel } from "../../ui/vitrina/admin-shell";
import { Link } from "@tanstack/react-router";

import {isFeatureVisible} from "../../lib/product-scope";

export const controlSections = {
  resumo: { title: "Visão geral", icon: LayoutDashboard },
  usuarios: { title: "Usuários cadastrados", icon: UsersRound },
  lojas: { title: "Lojas e proprietários", icon: StoreIcon },
  assinaturas: { title: "Assinaturas", icon: CalendarClock },
  seguranca: { title: "Segurança e sessões", icon: UserRoundCog },
  uso: { title: "Uso da plataforma", icon: BarChart3 },
  configuracoes: { title: "Planos e configurações", icon: Settings },
  operacao: { title: "Operação e suporte", icon: Headset },
  cobrancas: { title: "Financeiro", icon: CreditCard },
  ia: { title: "Gestão de IA", icon: Sparkles },
  auditoria: { title: "Histórico administrativo", icon: Activity },
  componentes: { title: "Biblioteca de interface", icon: Palette },
};

export type ControlSection = keyof typeof controlSections;

export function Control({ section, storeSlug }: { section: ControlSection; storeSlug?: string }) {
  const { db, session } = useSession();
  if (!db) return <main className="control-gate" data-admin-appearance="tailadmin"><BrandLink /><h1>Banco indisponível</h1></main>;
  if (session === undefined) return <main className="control-gate" data-admin-appearance="tailadmin"><BrandLink /><LoadingState label="Carregando sessão"/></main>;
  if (!session) return <ControlLogin db={db} />;
  return <AdminWorkspace key={session.user.id} db={db} section={section} storeSlug={storeSlug} />;
}

function AdminWorkspace({ db, section, storeSlug }: { db: SupabaseClient; section: ControlSection; storeSlug?: string }) {
  const [data, setData] = useState<ControlData | null>();
  const [notice, setNotice] = useState("");
  const [failed, setFailed] = useState(false);
  const [mfaRequired, setMfaRequired] = useState(false);
  const [authorizationLost,setAuthorizationLost]=useState(false);
  useEffect(() => {
    let current = true;
    void (async () => {
      const { data: isMember, error: membershipError } = await db.rpc("has_platform_admin_membership");
      if (membershipError) throw membershipError;
      if (isMember) {
        const { data: unlocked, error: unlockError } = await db.rpc("control_verified_admin_session");
        if (unlockError) throw unlockError;
        if (!unlocked) {
          if (current) setMfaRequired(true);
          return;
        }
      }
      const result = await loadControlData(db);
      if (current) setData(result);
    })().catch(() => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [db]);

  // The database protects every request. Also discard already loaded administrative
  // data when this tab's authorization is lost, including when returning to the tab.
  useEffect(()=>{
    if(!data||authorizationLost)return;
    let active=true;
    const verify=async()=>{
      try{
        const role=await db.rpc("control_verified_admin_session");
        if(active&&(role.error||role.data!==true)){setData(undefined);setAuthorizationLost(true);}
      }catch{if(active){setData(undefined);setAuthorizationLost(true);}}
    };
    const timer=window.setInterval(()=>void verify(),30000);
    const visible=()=>{if(document.visibilityState==="visible")void verify();};
    document.addEventListener("visibilitychange",visible);
    return()=>{active=false;window.clearInterval(timer);document.removeEventListener("visibilitychange",visible);};
  },[db,data,authorizationLost]);

  async function changeStatus(store: Store, reason: string) {
    await setSuspension(db, store, reason);
    setNotice(store.suspended_at?"Loja reativada. Alteração registrada.":"Loja suspensa. Alteração registrada.");
    try {
      setData(await loadControlData(db));
    } catch {
      setFailed(true);
    }
  }

  if(authorizationLost)return <ControlAccessShell title="Sessão administrativa encerrada" description="Por segurança, os dados administrativos foram ocultados. Entre novamente para continuar." step="restricted"><button className="ca-submit" type="button" onClick={()=>void db.auth.signOut({scope:"local"}).then(()=>window.location.replace("/control"))}>Entrar novamente</button></ControlAccessShell>;
  if (mfaRequired) return <ControlMfa db={db} />;
  if (failed) return <main className="control-gate" data-admin-appearance="tailadmin"><BrandLink /><h1>Control indisponível</h1>
    <p role="alert">{notice ? `${notice} Não foi possível recarregar os dados.` : "Não foi possível carregar os dados administrativos."}</p>
    <button type="button" onClick={() => window.location.reload()}>Tentar novamente</button>
  </main>;
  if (data === undefined) return <main className="control-gate" data-admin-appearance="tailadmin"><BrandLink /><LoadingState label="Verificando acesso administrativo"/></main>;
  if (data === null) return <ControlNotAuthorized db={db} />;

  const mobileSections=["resumo","usuarios","lojas","cobrancas"] as const;
  const mobileLabels={resumo:"Início",usuarios:"Usuários",lojas:"Lojas",cobrancas:"Financeiro"};
  return <AdminShell kind="control" mobileTabs={mobileSections.map(id=><Link key={id} to="/control" search={id==="resumo"?{}:{secao:id}} activeOptions={{exact:true,includeSearch:true}} data-shell-tab data-active={section===id} aria-current={section===id?"page":undefined}><MobileTabLabel icon={controlSections[id].icon} label={mobileLabels[id]}/></Link>)} moreActive={!mobileSections.some(id=>id===section)} title={controlSections[section].title} navigation={<nav aria-label="Áreas administrativas"><div className="ka-group"><span className="ka-label">Administração</span>{(Object.entries(controlSections) as [ControlSection,(typeof controlSections)[ControlSection]][]).filter(([id])=>id!=="ia"||isFeatureVisible("ai")).map(([id,{title,icon:Icon}])=><a href={id==="resumo"?"/control":"/control?secao="+id} key={id} aria-current={section===id?"page":undefined} aria-label={title} title={title}><Icon aria-hidden="true"/><span className="ka-text">{title}</span></a>)}</div></nav>}
 account={<nav aria-label="Conta administrativa"><a href="/control" aria-label="Sair do Control" onClick={event=>{event.preventDefault();void db.auth.signOut({ scope: "local" }).then(()=>window.location.replace("/control"));}}><LogOut aria-hidden="true"/><span className="ka-text">Sair do Control</span></a></nav>}>
 <div className="control-main"><header className="control-topbar"><div><small>Gestão da plataforma</small><h1>{controlSections[section].title}</h1></div><span><ShieldCheck size={17} aria-hidden="true"/> Acesso administrativo</span></header><div className="control-stage"><p role="status" className="control-notice">{notice}</p>{section==="resumo"&&<><Overview {...data}/><PlatformInsights db={db} overview/></>} {section==="lojas"&&(storeSlug ? <StoreDetail key={storeSlug} db={db} slug={storeSlug}/> : <StoreRegistry stores={data.stores} changeStatus={changeStatus}/>)} {section==="usuarios"&&<Accounts key="users" db={db}/>} {section==="assinaturas"&&<CanonicalFinancePending/>} {section==="seguranca"&&<Accounts key="security" db={db} mode="security"/>} {section==="uso"&&<PlatformInsights db={db}/>} {section==="configuracoes"&&<CommercialControl db={db}/>} {section==="operacao"&&<OperationsConsole db={db} stores={data.stores}/>} {section==="cobrancas"&&<CanonicalFinancePending/>} {section==="ia"&&isFeatureVisible("ai")&&<AIControl db={db} stores={data.stores}/>} {section==="auditoria"&&<><AccountAudit db={db}/><details><summary>Histórico anterior de lojas</summary><History {...data}/></details></>} {section==="componentes"&&<DesignSystem/>}</div></div></AdminShell>;
}

function ControlNotAuthorized({ db }: { db: SupabaseClient }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function initialize() {
    if (busy) return;
    setBusy(true); setMessage("");
    try {
      const { data } = await db.auth.getSession();
      if (!data.session) throw new UserError("Entre novamente para continuar.");
      const response = await fetch("/api/control/bootstrap", {
        method: "POST", headers: { Authorization: `Bearer ${data.session.access_token}` },
      });
      const result = await response.json() as { message?: string };
      if (!response.ok) throw apiError(response.status, result.message, {
        "Esta conta não pode inicializar o Control.": "Apenas a conta responsável pela plataforma pode configurar o Control.",
        "O Control já possui uma conta responsável.": "O Control já tem uma conta responsável. Entre com essa conta.",
      }, "Não foi possível preparar o acesso ao Control. Tente novamente.");
      window.location.reload();
    } catch (error) {
      setMessage(userErrorMessage(error, "Não foi possível preparar o acesso ao Control. Tente novamente."));
      setBusy(false);
    }
  }
  return <ControlAccessShell title="Acesso reservado a administradores" description="Somente o responsável cadastrado pela plataforma pode administrar lojas e cobranças." step="restricted"><div className="ca-form">
    <RippleButton className="ca-submit" rippleColor="var(--vt-ink)" type="button" disabled={busy} onClick={() => void initialize()}>
      {busy ? "Verificando…" : "Inicializar como responsável da plataforma"}
    </RippleButton>
    {message && <p className="ca-feedback" role="alert">{message}</p>}
    <a href="/control" onClick={event => {
      event.preventDefault();
      void db.auth.signOut({ scope: "local" }).then(() => window.location.replace("/control"));
    }}>Trocar conta administrativa</a>
  </div></ControlAccessShell>;
}
