import {CreditCard,LogOut,Menu,UserRound,ChevronDown,LayoutDashboard,Package,ShoppingBag,Store} from "lucide-react";
import {useEffect,useRef,useState,useId,type ReactNode} from "react";
import {Link} from "@tanstack/react-router";
import {BrandLink} from "../brand-link";
import {AdminShell} from "../../ui/vitrina/admin-shell";
import type {SalesMode} from "../../lib/catalog";
import {sections,groups,groupFor,sectionLabel,type Section} from "./navigation-model";
import "./navigation-shell.css";
export {sections,type Section} from "./navigation-model";

function SectionLink({id,section,previewHref,onClick,label}:{id:Section;section:Section;previewHref:string;onClick?:()=>void;label?:string}){
 const item=sections.find(x=>x.id===id)!;const Icon=item.icon;const caption=label??item.label;
 if(id==="previa")return <a href={previewHref} target="_blank" rel="noopener noreferrer" title={caption} aria-label={caption} onClick={onClick}><Icon aria-hidden="true"/><span className="ka-text">{caption}</span></a>;
 return <Link to="/painel" search={id==="visao-geral"?{}:{secao:id}} activeOptions={{exact:true}} aria-current={section===id?"page":undefined} activeProps={{"aria-current":section===id?"page":undefined}} title={caption} aria-label={caption} onClick={onClick}><Icon aria-hidden="true"/><span className="ka-text">{caption}</span></Link>;
}
function MerchantNavigation({section,ready,previewHref,mode,onClick}:{section:Section;ready?:boolean;previewHref:string;mode:SalesMode;onClick?:()=>void}){
 const prefix=useId();
 const selected=groupFor(section);
 // Start the overview with every group collapsed. A direct section link reveals only its own group.
 const [open,setOpen]=useState<string[]>(()=>selected?[selected]:[]);
 useEffect(()=>{
   if(section==="visao-geral")setOpen(current=>current.length?[]:current);
   else if(selected)setOpen(current=>current.includes(selected)?current:[...current,selected]);
 },[section,selected]);
 const toggle=(id:string)=>setOpen(current=>current.includes(id)?current.filter(x=>x!==id):[...current,id]);
 return <nav aria-label="Operação da loja" className="merchant-topic-nav">
 <div className="ka-group merchant-nav-group"><span className="ka-label merchant-nav-label">Início</span><SectionLink id="visao-geral" section={section} previewHref={previewHref} onClick={onClick}/>{ready&&<><SectionLink id="configurar-loja" label={sectionLabel("configurar-loja",mode)} section={section} previewHref={previewHref} onClick={onClick}/><SectionLink id="ia" section={section} previewHref={previewHref} onClick={onClick}/></>}</div>
 {ready&&groups.map(group=>{
  const Icon=group.icon,expanded=open.includes(group.id);
  const activeMode="mode" in group&&group.mode===mode;
  return <div className="ka-group merchant-nav-group merchant-topic" key={group.id}>
   <button className="merchant-topic-toggle" type="button" aria-label={group.label} title={group.label} aria-expanded={expanded} aria-controls={prefix+"-"+group.id} data-active={selected===group.id} onClick={()=>toggle(group.id)}><Icon aria-hidden="true"/><span className="ka-text">{group.label}</span>{activeMode&&<span className="merchant-mode-dot" title="Modalidade atual" aria-label="Modalidade atual"/>}<ChevronDown className="merchant-topic-chevron" aria-hidden="true"/></button>
   <div className="merchant-topic-items" id={prefix+"-"+group.id} hidden={!expanded}>{group.items.map(id=><SectionLink key={id} id={id} section={section} previewHref={previewHref} onClick={onClick}/>)}</div>
  </div>;
 })}
 {ready&&<div className="ka-group merchant-nav-group merchant-upgrade-link"><SectionLink id="upgrades" section={section} previewHref={previewHref} onClick={onClick}/></div>}
 </nav>;
}
export function Workspace({section,ready,storefrontHref,onboardingStep,signOut,children,mode="catalog"}:{section:Section;ready?:boolean;storefrontHref?:string;onboardingStep?:number;signOut?:()=>void;children:ReactNode;mode?:SalesMode}){
 const previewHref=storefrontHref??"/painel?secao=previa";
 const [expanded,setExpanded]=useState(false);
 const main=useRef<HTMLElement>(null);
 function closeMenu(){if(expanded)main.current?.focus();setExpanded(false);}
 if(onboardingStep===undefined)return <AdminShell kind="merchant" immersive={ready&&section==="ia"} title={sectionLabel(section,mode)}
 navigation={<MerchantNavigation section={section} ready={ready} mode={mode} previewHref={previewHref}/>}
 account={<nav aria-label="Conta"><a href="/checkout" aria-label="Meu plano" title="Meu plano"><CreditCard aria-hidden="true"/><span className="ka-text">Meu plano</span></a><a href="/conta" aria-label="Minha conta" title="Minha conta"><UserRound aria-hidden="true"/><span className="ka-text">Minha conta</span></a>{signOut&&<button type="button" aria-label="Sair da conta" title="Sair da conta" onClick={signOut}><LogOut aria-hidden="true"/><span className="ka-text">Sair da conta</span></button>}</nav>}><div className="merchant-content">{children}</div></AdminShell>;
 return <div className="merchant-workspace" data-onboarding={onboardingStep<7}>
  <aside className="merchant-sidebar"><div className="merchant-sidebar-header"><BrandLink href="/painel" className="merchant-vitrina-brand" tone={onboardingStep<7?"dark":"light"}/><button className="merchant-menu" type="button" aria-expanded={expanded} aria-controls="merchant-navigation" onClick={()=>setExpanded(!expanded)}><Menu aria-hidden="true"/> Menu</button></div>
   <div id="merchant-navigation" className="merchant-navigation" data-expanded={expanded}>
    {onboardingStep<7&&<div className="remote-onboard-rail"><h2>Seu espaço está tomando forma</h2><div className="remote-onboard-steps">{(["Cadastro","Layout","Ativação"] as const).map((label,i)=>{const stage=onboardingStep<6?1:2;return <div key={label} className="remote-onboard-step" aria-current={i===stage?"step":undefined} data-current={i===stage} data-done={i<stage}><span>{i<stage?"✓":i+1}</span>{label}</div>})}</div></div>}
    <MerchantNavigation section={section} ready={ready} mode={mode} previewHref={previewHref} onClick={closeMenu}/>
    <nav className="merchant-account-nav" aria-label="Conta"><a href="/checkout"><CreditCard aria-hidden="true"/>Meu plano</a><a href="/conta"><UserRound aria-hidden="true"/>Minha conta</a>{signOut&&<button type="button" onClick={()=>{closeMenu();signOut();}}><LogOut aria-hidden="true"/>Sair da conta</button>}</nav>
   </div>
  </aside>
  {ready&&<nav className="merchant-mobile-nav" aria-label="Navegação rápida">{([{id:"visao-geral",label:"Início",icon:LayoutDashboard},{id:"produtos",label:"Produtos",icon:Package},{id:"pedidos",label:"Pedidos",icon:ShoppingBag},{id:"previa",label:"Vitrine",icon:Store}] as const).map(({id,label,icon:Icon})=>id==="previa"?<a key={id} href={previewHref} target="_blank" rel="noopener noreferrer" onClick={closeMenu}><Icon size={18} aria-hidden="true"/>{label}</a>:<Link key={id} to="/painel" search={id==="visao-geral"?{}:{secao:id}} activeOptions={{exact:true}} aria-current={section===id?"page":undefined} activeProps={{"aria-current":section===id?"page":undefined}} onClick={closeMenu}><Icon size={18} aria-hidden="true"/>{label}</Link>)}</nav>}
  <main ref={main} tabIndex={-1} className="merchant-content">{children}</main>
 </div>;
}
