import type { ReactNode } from "react";
import { ArrowLeft, Settings, Store, UserRound } from "lucide-react";
import { Link, useRouterState } from "@tanstack/react-router";
import { AdminShell, MobileTabLabel } from "../ui/vitrina/admin-shell";
import { PageHeading } from "../ui/vitrina/dashboard";
import "../ui/vitrina/settings-shell.css";

export function RemoteSettingsShell({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  const path = useRouterState({ select: state => state.location.pathname });
  return <AdminShell kind="merchant" title={title} mobileTabs={<><Link to="/painel" search={{}} data-shell-tab data-active={false}><MobileTabLabel icon={Store} label="Painel"/></Link><Link to="/conta" data-shell-tab data-active={path==="/conta"} aria-current={path==="/conta"?"page":undefined}><MobileTabLabel icon={UserRound} label="Conta"/></Link></>} moreActive={path!=="/conta"}
    navigation={<nav aria-label="Configurações da conta"><div className="ka-group"><span className="ka-label">Minha loja</span>
      <a href="/painel" aria-label="Painel" title="Painel"><Store aria-hidden="true"/><span className="ka-text">Painel</span></a>
      <a href="/conta" aria-label="Minha conta" title="Minha conta" aria-current={path === "/conta" ? "page" : undefined}><Settings aria-hidden="true"/><span className="ka-text">Minha conta</span></a>
    </div></nav>}
    account={<a href="/painel" aria-label="Voltar ao painel" title="Voltar ao painel"><ArrowLeft aria-hidden="true"/><span className="ka-text">Voltar ao painel</span></a>}>
    <section className="ka-settings"><PageHeading title={title} description={subtitle}/><div className="ka-settings-body">{children}</div></section>
  </AdminShell>;
}
