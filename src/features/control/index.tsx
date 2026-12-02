import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Activity, LogOut, CreditCard, LayoutDashboard, Palette, ShieldCheck, Store as StoreIcon } from "lucide-react";
import { useSession } from "../../lib/session";
import { BrandLink } from "../../components/brand-link";
import { loadControlData, setSuspension, type ControlData, type Store } from "./repository";
import { StoreRegistry } from "./stores";
import { Charges, History, Overview } from "./views";
import { DesignSystem } from "./design-system";
import { BetaInvites } from "./beta";
import { ControlMfa } from "./mfa";
import "./control.css";

export const controlSections = {
  resumo: { title: "Visão geral", icon: LayoutDashboard },
  lojas: { title: "Lojas e proprietários", icon: StoreIcon },
  cobrancas: { title: "Cobranças", icon: CreditCard },
  auditoria: { title: "Histórico administrativo", icon: Activity },
  componentes: { title: "Biblioteca de interface", icon: Palette },
  beta: { title: "Beta fechado", icon: ShieldCheck },
};

export type ControlSection = keyof typeof controlSections;

export function Control({ section }: { section: ControlSection }) {
  const { db, session } = useSession();
  if (!db) return <main className="control-gate"><h1>Banco indisponível</h1></main>;
  if (session === undefined) return <main className="control-gate"><p role="status">Carregando sessão…</p></main>;
  if (!session) return <main className="control-gate"><h1>Acesso administrativo</h1><a href="/acesso?admin=true">Entrar com uma conta autorizada</a></main>;
  return <AdminWorkspace key={session.user.id} db={db} section={section} />;
}

function AdminWorkspace({ db, section }: { db: SupabaseClient; section: ControlSection }) {
  const [data, setData] = useState<ControlData | null>();
  const [notice, setNotice] = useState("");
  const [failed, setFailed] = useState(false);
  const [mfaRequired, setMfaRequired] = useState(false);
  useEffect(() => {
    let current = true;
    void (async () => {
      const { data: isMember, error: membershipError } = await db.rpc("has_platform_admin_membership");
      if (membershipError) throw membershipError;
      if (isMember) {
        const { data: level, error: levelError } = await db.auth.mfa.getAuthenticatorAssuranceLevel();
        if (levelError) throw levelError;
        if (level.currentLevel !== "aal2") {
          if (current) setMfaRequired(true);
          return;
        }
      }
      const result = await loadControlData(db);
      if (current) setData(result);
    })().catch(() => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [db]);

  async function changeStatus(store: Store, reason: string) {
    await setSuspension(db, store, reason);
    setNotice("Situação atualizada e registrada.");
    try {
      setData(await loadControlData(db));
    } catch {
      setFailed(true);
    }
  }

  if (mfaRequired) return <ControlMfa db={db} />;
  if (failed) return <main className="control-gate"><h1>Control indisponível</h1>
    <p role="alert">{notice ? `${notice} Não foi possível recarregar os dados.` : "Não foi possível carregar os dados administrativos."}</p>
    <button type="button" onClick={() => window.location.reload()}>Tentar novamente</button>
  </main>;
  if (data === undefined) return <main className="control-gate"><p role="status">Verificando acesso administrativo…</p></main>;
  if (data === null) return <ControlNotAuthorized db={db} />;

  return <main className="control-workspace">
    <aside className="control-sidebar" aria-label="Navegação do Control">
      <div className="control-global">
        <div className="control-brand-line"><BrandLink href="/control" className="control-brand-link" /><span>Control</span></div>
      </div>
      <div className="control-nav-caption">Administração</div>
      <nav className="control-sections" aria-label="Áreas administrativas">
        {(Object.entries(controlSections) as [ControlSection, (typeof controlSections)[ControlSection]][]).map(([id, { title, icon: Icon }]) =>
          <a href={id === "resumo" ? "/control" : `/control?secao=${id}`} key={id} aria-current={section === id ? "page" : undefined}>
            <Icon size={18} aria-hidden="true" /><span>{title}</span>
          </a>)}
      </nav>
      <div className="control-sidebar-footer">
        <a href="/acesso?admin=true" onClick={event => { event.preventDefault(); void db.auth.signOut().then(() => window.location.replace("/acesso?admin=true")); }}><LogOut size={17} aria-hidden="true" /> Sair do Control</a>
        <span><ShieldCheck size={15} aria-hidden="true" /> Acesso administrativo</span>
      </div>
    </aside>
    <div className="control-main">
      <header className="control-topbar">
        <div><small>Gestão da plataforma</small><h1>{controlSections[section].title}</h1></div>
        <span><ShieldCheck size={17} aria-hidden="true" /> Ambiente administrativo</span>
      </header>
      <div className="control-stage">
        <p role="status" className="control-notice">{notice}</p>
        {section === "resumo" && <Overview {...data} />}
        {section === "lojas" && <StoreRegistry stores={data.stores} changeStatus={changeStatus} />}
        {section === "cobrancas" && <Charges {...data} />}
        {section === "auditoria" && <History {...data} />}
        {section === "componentes" && <DesignSystem />}
        {section === "beta" && <BetaInvites db={db} />}
      </div>
    </div>
  </main>;
}

function ControlNotAuthorized({ db }: { db: SupabaseClient }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function initialize() {
    if (busy) return;
    setBusy(true); setMessage("");
    try {
      const { data } = await db.auth.getSession();
      if (!data.session) throw new Error("Entre novamente.");
      const response = await fetch("/api/control/bootstrap", {
        method: "POST", headers: { Authorization: `Bearer ${data.session.access_token}` },
      });
      const result = await response.json() as { message?: string };
      if (!response.ok) throw new Error(result.message ?? "Inicialização não disponível.");
      window.location.reload();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Não foi possível iniciar o Control.");
      setBusy(false);
    }
  }
  return <main className="control-gate">
    <h1>Acesso reservado a administradores</h1>
    <p>Somente o responsável cadastrado pela plataforma pode administrar lojas e cobranças.</p>
    <button type="button" disabled={busy} onClick={() => void initialize()}>
      {busy ? "Verificando…" : "Inicializar como responsável da plataforma"}
    </button>
    {message && <p role="alert">{message}</p>}
    <a href="/acesso?admin=true" onClick={event => {
      event.preventDefault();
      void db.auth.signOut().then(() => window.location.replace("/acesso?admin=true"));
    }}>Trocar conta administrativa</a>
  </main>;
}
