import type { ReactNode } from "react";
import { ArrowLeft, CreditCard, Settings, ShieldCheck, Store } from "lucide-react";
import { useRouterState } from "@tanstack/react-router";
import { BrandLink } from "./brand-link";
import "../styles/remote-settings.css";

export function RemoteSettingsShell({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  const path = useRouterState({ select: state => state.location.pathname });
  return <main className="remote-settings-layout">
    <aside className="remote-settings-nav">
      <div className="remote-settings-brand"><BrandLink /></div>
      <p>Minha loja</p>
      <nav aria-label="Configurações da conta">
        <a href="/painel"><Store size={18} aria-hidden="true" /> Painel</a>
        <a href="/conta" aria-current={path === "/conta" ? "page" : undefined}><Settings size={18} aria-hidden="true" /> Minha conta</a>
        <a href="/checkout" aria-current={path === "/checkout" ? "page" : undefined}><CreditCard size={18} aria-hidden="true" /> Meu plano</a>
      </nav>
      <a className="remote-settings-return" href="/painel"><ArrowLeft size={17} aria-hidden="true" /> Voltar ao painel</a>
    </aside>
    <div className="remote-settings-main">
      <header className="remote-settings-header"><div><small>{path === "/checkout" ? "Assinatura da loja" : "Configurações"}</small><h1>{title}</h1></div>{path !== "/checkout" && <span><ShieldCheck size={17} aria-hidden="true" /> Conta protegida</span>}</header>
      <div className="remote-settings-content"><p className="remote-settings-subtitle">{subtitle}</p>{children}</div>
    </div>
  </main>;
}
