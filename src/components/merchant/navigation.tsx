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

export function Workspace({ section, ready, admin, onboardingStep, signOut, children }: {
  section: Section; ready?: boolean; admin?: boolean; onboardingStep?: number; signOut?: () => void; children: ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  const main = useRef<HTMLElement>(null);
  const closeMenu = () => {
    if (expanded) main.current?.focus();
    setExpanded(false);
  };
  return <div className="kat-workspace merchant-workspace" data-onboarding={onboardingStep !== undefined && onboardingStep < 7}>
    <aside className="kat-sidebar merchant-sidebar">
      <div className="merchant-sidebar-header">
        <Link className="merchant-vitrina-brand" to="/painel"><Store size={19} aria-hidden="true" /> Vitrina</Link>
        <button className="merchant-menu" type="button" aria-expanded={expanded} aria-controls="merchant-navigation" onClick={() => setExpanded(!expanded)}>
          <Menu aria-hidden="true" /> Menu
        </button>
      </div>
      <div id="merchant-navigation" className="merchant-navigation" data-expanded={expanded}>
        {onboardingStep !== undefined && onboardingStep < 7 && <div className="remote-onboard-rail">
          <h2>Crie sua loja em poucos passos</h2>
          <div className="remote-onboard-steps">{(["Cadastro","Informações","Personalização","Publicar"] as const).map((label,i) => {
            const stage = onboardingStep <= 2 ? 1 : onboardingStep <= 4 ? 2 : 3;
            return <div key={label} className="remote-onboard-step" aria-current={i === stage ? "step" : undefined} data-current={i===stage} data-done={i<stage}>
              <span>{i<stage ? "✓" : i+1}</span>{label}
            </div>;
          })}</div>
        </div>}
        <nav aria-label="Operação da loja">
          {([
            ["Operação", ["visao-geral", "pedidos", "clientes", "faturamento"]],
            ["Catálogo", ["produtos", "categorias", "estoque", "importar"]],
            ["Loja", ["configuracao", "previa"]],
          ] as const).map(([group, ids]) => {
            const links = sections.filter(item => (ready || item.id === "visao-geral") && ids.some(id => id === item.id));
            return links.length ? <div className="merchant-nav-group" key={group}>
              <small className="merchant-nav-label">{group}</small>
              {links.map(({ id, icon: Icon, label }) => <Link key={id} to="/painel" search={id === "visao-geral" ? {} : { secao: id }}
                activeOptions={{ exact: true }} aria-current={section === id ? "page" : undefined} activeProps={{ "aria-current": section === id ? "page" : undefined }} onClick={closeMenu}>
                <Icon aria-hidden="true" />{label}
              </Link>)}
            </div> : null;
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
