import type { ReactNode } from "react";
import { ArrowLeft, CreditCard, Settings, ShieldCheck, Store } from "lucide-react";
import { BrandLink } from "./brand-link";
import "../styles/remote-settings.css";

export function RemoteSettingsShell({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return <main className="remote-settings-layout">
    <aside className="remote-settings-nav">
      <div className="remote-settings-brand"><BrandLink /></div>
      <p>Minha Vitrina</p>
      <nav aria-label="Configurações da conta">
        <a href="/painel"><Store size={18} aria-hidden="true" /> Painel</a>
        <a href="/conta"><Settings size={18} aria-hidden="true" /> Minha conta</a>
        <a href="/checkout"><CreditCard size={18} aria-hidden="true" /> Assinatura</a>
      </nav>
      <a className="remote-settings-return" href="/painel"><ArrowLeft size={17} aria-hidden="true" /> Voltar ao painel</a>
    </aside>
    <div className="remote-settings-main">
      <header className="remote-settings-header"><div><small>Configurações</small><h1>{title}</h1></div><span><ShieldCheck size={17} aria-hidden="true" /> Conta protegida</span></header>
      <div className="remote-settings-content"><p className="remote-settings-subtitle">{subtitle}</p>{children}</div>
    </div>
  </main>;
}
