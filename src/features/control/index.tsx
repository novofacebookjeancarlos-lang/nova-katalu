import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Activity, ArrowLeft, CreditCard, LayoutDashboard, ShieldCheck, Store as StoreIcon } from "lucide-react";
import { useSession } from "../../lib/session";
import { loadControlData, setSuspension, type ControlData, type Store } from "./repository";
import { StoreRegistry } from "./stores";
import { Charges, History, Overview } from "./views";
import "./control.css";

export const controlSections = {
  resumo: { title: "Visão geral", icon: LayoutDashboard },
  lojas: { title: "Lojas e proprietários", icon: StoreIcon },
  cobrancas: { title: "Cobranças", icon: CreditCard },
  auditoria: { title: "Histórico administrativo", icon: Activity },
};

export type ControlSection = keyof typeof controlSections;

export function Control({ section }: { section: ControlSection }) {
  const { db, session } = useSession();
  if (!db) return <main className="control-gate"><h1>Banco indisponível</h1></main>;
  if (session === undefined) return <main className="control-gate"><p role="status">Carregando sessão…</p></main>;
  if (!session) return <main className="control-gate"><h1>Acesso administrativo</h1><a href="/acesso">Entrar com uma conta autorizada</a></main>;
  return <AdminWorkspace key={session.user.id} db={db} section={section} />;
}

function AdminWorkspace({ db, section }: { db: SupabaseClient; section: ControlSection }) {
  const [data, setData] = useState<ControlData | null>();
  const [notice, setNotice] = useState("");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let current = true;
    void loadControlData(db).then(result => { if (current) setData(result); }).catch(() => { if (current) setFailed(true); });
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

  if (failed) return <main className="control-gate"><h1>Control indisponível</h1>
    <p role="alert">{notice ? `${notice} Não foi possível recarregar os dados.` : "Não foi possível carregar os dados administrativos."}</p>
    <button type="button" onClick={() => window.location.reload()}>Tentar novamente</button>
  </main>;
  if (data === undefined) return <main className="control-gate"><p role="status">Verificando acesso administrativo…</p></main>;
  if (data === null) return <main className="control-gate"><h1>Acesso reservado a administradores</h1><a href="/painel">Voltar ao painel</a></main>;

  return <main className="control-workspace">
    <header className="control-global">
      <strong><ShieldCheck size={22} aria-hidden="true" /> Vitrina Control</strong>
      <a href="/painel"><ArrowLeft size={16} aria-hidden="true" /> Painel do lojista</a>
    </header>
    <nav className="control-sections" aria-label="Administração da plataforma">
      {(Object.entries(controlSections) as [ControlSection, (typeof controlSections)[ControlSection]][]).map(([id, { title, icon: Icon }]) =>
        <a href={id === "resumo" ? "/control" : `/control?secao=${id}`} key={id} aria-current={section === id ? "page" : undefined}>
          <Icon size={17} aria-hidden="true" /> {title}
        </a>)}
    </nav>
    <div className="control-stage">
      <h1>{controlSections[section].title}</h1>
      <p role="status" className="control-notice">{notice}</p>
      {section === "resumo" && <Overview {...data} />}
      {section === "lojas" && <StoreRegistry stores={data.stores} changeStatus={changeStatus} />}
      {section === "cobrancas" && <Charges {...data} />}
      {section === "auditoria" && <History {...data} />}
    </div>
  </main>;
}
