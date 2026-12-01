import { BrandLink } from "../brand-link";
import { ChartNoAxesColumn, UsersRound, CreditCard, Eye, LayoutDashboard, LogOut, Menu, Package, Settings, ShoppingBag, Store, Tags, Upload, UserRound, Warehouse } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";

export const sections = [
  { id: "visao-geral", label: "Visão geral", icon: LayoutDashboard },
  { id: "produtos", label: "Produtos", icon: Package },
  { id: "categorias", label: "Categorias", icon: Tags },
  { id: "pedidos", label: "Pedidos", icon: ShoppingBag },
  { id: "clientes", label: "Clientes", icon: UsersRound },
  { id: "faturamento", label: "Faturamento", icon: ChartNoAxesColumn },
  { id: "previa", label: "Minha vitrine", icon: Eye },
  { id: "estoque", label: "Estoque", icon: Warehouse },
  { id: "importar", label: "Importar catálogo", icon: Upload },
  { id: "configuracao", label: "Aparência", icon: Settings },
] as const;
export type Section = (typeof sections)[number]["id"];

const navGroups: { label: string; ids: Section[] }[] = [
  { label: "Início", ids: ["visao-geral"] },
  { label: "Vendas", ids: ["pedidos", "clientes", "faturamento"] },
  { label: "Catálogo", ids: ["produtos", "categorias", "estoque", "importar", "previa"] },
  { label: "Personalização", ids: ["configuracao"] },
];

export function Workspace({ section, ready, admin, signOut, onboarding, children }: {
  section: Section; ready?: boolean; admin?: boolean; onboarding?: boolean; signOut?: () => void; children: ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  const main = useRef<HTMLElement>(null);
  const closeMenu = () => {
    if (expanded) main.current?.focus();
    setExpanded(false);
  };
  return <div className={`kat-workspace merchant-workspace${onboarding ? " vr-onboarding-workspace" : ""}`}>
    <aside className="kat-sidebar merchant-sidebar">
      <div className="merchant-sidebar-header">
        <BrandLink />
        <button className="merchant-menu" type="button" aria-expanded={expanded} aria-controls="merchant-navigation" onClick={() => setExpanded(!expanded)}>
          <Menu aria-hidden="true" /> Menu
        </button>
      </div>
      <div id="merchant-navigation" className="merchant-navigation" data-expanded={expanded}>
        <nav aria-label="Operação da loja">
          {navGroups.map(group => {
            const items = sections.filter(item => group.ids.includes(item.id) && (ready || item.id === "visao-geral"));
            if (!items.length) return null;
            return <div className="merchant-nav-group" key={group.label}>
              <small className="merchant-nav-label">{group.label}</small>
              {items.map(({ id, icon: Icon, label }) =>
                <Link key={id} to="/painel" search={id === "visao-geral" ? {} : { secao: id }}
                  activeOptions={{ exact: true }} aria-current={section === id ? "page" : undefined}
                  activeProps={{ "aria-current": section === id ? "page" : undefined }} onClick={closeMenu}>
                  <Icon aria-hidden="true" />{label}
                </Link>)}
            </div>;
          })}
        </nav>
        <nav className="merchant-account-nav" aria-label="Conta">
          <a href="/checkout"><CreditCard aria-hidden="true" />Assinatura</a>
          <a href="/conta"><UserRound aria-hidden="true" />Minha conta</a>
          {admin && <a href="/control"><Settings aria-hidden="true" />Control</a>}
          {signOut && <button type="button" onClick={() => { closeMenu(); signOut(); }}><LogOut aria-hidden="true" />Sair da conta</button>}
        </nav>
      </div>
    </aside>
    {ready && <nav className="merchant-mobile-nav" aria-label="Navegação rápida">
      {([{ id: "visao-geral", label: "Início", icon: LayoutDashboard }, { id: "produtos", label: "Produtos", icon: Package },
        { id: "pedidos", label: "Pedidos", icon: ShoppingBag }, { id: "previa", label: "Vitrine", icon: Store }] as const)
        .map(({ id, label, icon: Icon }) => <Link key={id} to="/painel" search={id === "visao-geral" ? {} : { secao: id }}
          activeOptions={{ exact: true }} aria-current={section === id ? "page" : undefined} onClick={closeMenu}><Icon size={18} aria-hidden="true" />{label}</Link>)}
    </nav>}
    <main ref={main} tabIndex={-1} className="kat-content merchant-content">{children}</main>
  </div>;
}
