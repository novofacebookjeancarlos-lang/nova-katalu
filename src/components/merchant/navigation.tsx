import { ChartNoAxesColumn, UsersRound, CreditCard, Eye, LayoutDashboard, LogOut, Menu, Package, Settings, ShoppingBag, Store, Tags, Upload, UserRound, Warehouse, Sparkles, Globe, ListChecks, FileSpreadsheet, ShoppingCart } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { BrandLink } from "../brand-link";
import "./navigation-shell.css";
import { AdminShell } from "../../ui/vitrina/admin-shell";

export const sections = [
  { id: "visao-geral", label: "Visão geral", icon: LayoutDashboard },
  { id: "ia", label: "Katálu IA", icon: Sparkles },
  { id: "produtos", label: "Produtos", icon: Package },
  { id: "categorias", label: "Categorias", icon: Tags },
  { id: "pedidos", label: "Pedidos", icon: ShoppingBag },
  { id: "clientes", label: "Clientes", icon: UsersRound },
  { id: "faturamento", label: "Financeiro", icon: ChartNoAxesColumn },
  { id: "previa", label: "Minha vitrine", icon: Eye },
  { id: "estoque", label: "Estoque", icon: Warehouse },
  { id: "importar", label: "Importar catálogo", icon: Upload },
  { id: "configuracao", label: "Configurações", icon: Settings },
  { id: "dominio", label: "Domínio próprio", icon: Globe },
  { id: "ia-lote", label: "IA em lote", icon: ListChecks },
  { id: "google-shopping", label: "Google Shopping", icon: ShoppingCart },
  { id: "erp-contador", label: "ERP e Contador", icon: FileSpreadsheet },
] as const;
export type Section = (typeof sections)[number]["id"];

export function Workspace({ section, ready, storefrontHref, onboardingStep, signOut, children }: {
  section: Section; ready?: boolean; storefrontHref?: string; onboardingStep?: number; signOut?: () => void; children: ReactNode;
}) {
  const previewHref = storefrontHref ?? "/painel?secao=previa";
  const [expanded, setExpanded] = useState(false);
  const main = useRef<HTMLElement>(null);
  const closeMenu = () => {
    if (expanded) main.current?.focus();
    setExpanded(false);
  };
  if(onboardingStep===undefined) return <AdminShell kind="merchant" immersive={ready && section === "ia"} title={sections.find(item=>item.id===section)?.label??"Visão geral"}
 navigation={<nav aria-label="Operação da loja">{([["Início",["visao-geral","ia"]],["Vendas",["pedidos","clientes","faturamento"]],["Catálogo",["produtos","categorias","estoque","importar"]],["Minha loja",["configuracao","previa"]],["Upgrades",["dominio","ia-lote","google-shopping","erp-contador"]]] as const).map(([group,ids])=><div className="ka-group" key={group}><span className="ka-label">{group}</span>{sections.filter(item=>(ready||item.id==="visao-geral")&&ids.some(id=>id===item.id)).map(({id,label,icon:Icon})=>id==="previa"?<a key={id} href={previewHref} target="_blank" rel="noopener noreferrer" title={label} aria-label={label}><Icon aria-hidden="true"/><span className="ka-text">{label}</span></a>:<Link key={id} to="/painel" search={id==="visao-geral"?{}:{secao:id}} activeOptions={{exact:true}} aria-current={section===id?"page":undefined} activeProps={{"aria-current":section===id?"page":undefined}} title={label} aria-label={label}><Icon aria-hidden="true"/><span className="ka-text">{label}</span></Link>)}</div>)}</nav>}
 account={<nav aria-label="Conta"><a href="/checkout" aria-label="Meu plano" title="Meu plano"><CreditCard aria-hidden="true"/><span className="ka-text">Meu plano</span></a><a href="/conta" aria-label="Minha conta" title="Minha conta"><UserRound aria-hidden="true"/><span className="ka-text">Minha conta</span></a>{signOut&&<button type="button" aria-label="Sair da conta" title="Sair da conta" onClick={signOut}><LogOut aria-hidden="true"/><span className="ka-text">Sair da conta</span></button>}</nav>}><div className="merchant-content">{children}</div></AdminShell>;
  return <div className="merchant-workspace" data-onboarding={onboardingStep !== undefined && onboardingStep < 7}>
    <aside className="merchant-sidebar">
      <div className="merchant-sidebar-header">
        <BrandLink href="/painel" className="merchant-vitrina-brand" tone={onboardingStep !== undefined && onboardingStep < 7 ? "dark" : "light"} />
        <button className="merchant-menu" type="button" aria-expanded={expanded} aria-controls="merchant-navigation" onClick={() => setExpanded(!expanded)}>
          <Menu aria-hidden="true" /> Menu
        </button>
      </div>
      <div id="merchant-navigation" className="merchant-navigation" data-expanded={expanded}>
        {onboardingStep !== undefined && onboardingStep < 7 && <div className="remote-onboard-rail">
          <h2>Seu espaço está tomando forma</h2>
          <div className="remote-onboard-steps">{(["Cadastro","Layout","Ativação"] as const).map((label,i) => {
            const stage = onboardingStep < 6 ? 1 : 2;
            return <div key={label} className="remote-onboard-step" aria-current={i === stage ? "step" : undefined} data-current={i===stage} data-done={i<stage}>
              <span>{i<stage ? "✓" : i+1}</span>{label}
            </div>;
          })}</div>
        </div>}
        <nav aria-label="Operação da loja">
          {([
            ["Operação", ["visao-geral", "ia", "pedidos", "clientes", "faturamento"]],
            ["Catálogo", ["produtos", "categorias", "estoque", "importar"]],
            ["Loja", ["configuracao", "previa"]],
            ["Upgrades", ["dominio", "ia-lote", "google-shopping", "erp-contador"]],
          ] as const).map(([group, ids]) => {
            const links = sections.filter(item => (ready || item.id === "visao-geral") && ids.some(id => id === item.id));
            return links.length ? <div className="merchant-nav-group" key={group}>
              <small className="merchant-nav-label">{group}</small>
              {links.map(({ id, icon: Icon, label }) => id === "previa"
                ? <a key={id} href={previewHref} target="_blank" rel="noopener noreferrer" onClick={closeMenu}>
                    <Icon aria-hidden="true" />{label}
                  </a>
                : <Link key={id} to="/painel" search={id === "visao-geral" ? {} : { secao: id }}
                activeOptions={{ exact: true }} aria-current={section === id ? "page" : undefined} activeProps={{ "aria-current": section === id ? "page" : undefined }} onClick={closeMenu}>
                <Icon aria-hidden="true" />{label}
              </Link>)}
            </div> : null;
          })}
        </nav>
        <nav className="merchant-account-nav" aria-label="Conta">
          <a href="/checkout"><CreditCard aria-hidden="true" />Meu plano</a>
          <a href="/conta"><UserRound aria-hidden="true" />Minha conta</a>
          {signOut && <button type="button" onClick={() => { closeMenu(); signOut(); }}><LogOut aria-hidden="true" />Sair da conta</button>}
        </nav>
      </div>
    </aside>
    {ready && <nav className="merchant-mobile-nav" aria-label="Navegação rápida">
      {([{ id: "visao-geral", label: "Início", icon: LayoutDashboard }, { id: "produtos", label: "Produtos", icon: Package },
        { id: "pedidos", label: "Pedidos", icon: ShoppingBag }, { id: "previa", label: "Vitrine", icon: Store }] as const)
        .map(({ id, label, icon: Icon }) => id === "previa"
          ? <a key={id} href={previewHref} target="_blank" rel="noopener noreferrer" onClick={closeMenu}>
              <Icon size={18} aria-hidden="true" />{label}
            </a>
          : <Link key={id} to="/painel" search={id === "visao-geral" ? {} : { secao: id }}
          activeOptions={{ exact: true }} aria-current={section === id ? "page" : undefined} onClick={closeMenu}><Icon size={18} aria-hidden="true" />{label}</Link>)}
    </nav>}
    <main ref={main} tabIndex={-1} className="merchant-content">{children}</main>
  </div>;
}
