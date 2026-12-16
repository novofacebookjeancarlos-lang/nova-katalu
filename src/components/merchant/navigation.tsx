import {LogOut,UserRound,ChevronDown,Search,Plus} from "lucide-react";
import {useEffect,useState,useId,useRef,type ReactNode} from "react";
import {Link,useNavigate,useLocation} from "@tanstack/react-router";
import {AdminShell,MobileTabLabel} from "../../ui/vitrina/admin-shell";
import type {SalesMode} from "../../lib/catalog";
import {sections,visibleGroups,primaryNavigationSection,groupFor,sectionLabel,type Section} from "./navigation-model";
import "../../ui";
import {AdminLoading} from "../../ui/patterns/layout";
export {sections,type Section} from "./navigation-model";

function SectionLink({id,section,previewHref,onClick,label}:{id:Section;section:Section;previewHref:string;onClick?:()=>void;label?:string}){
 const item=sections.find(s=>s.id===id)!;const Icon=item.icon;const caption=label??item.label;
 if(id==="previa")return <a className="pt-shell-link" href={previewHref} target="_blank" rel="noopener noreferrer" title={caption} aria-label={caption} onClick={onClick}><Icon className="pt-shell-icon" aria-hidden="true"/><span className="ka-text pt-shell-text">{caption}</span></a>;
 return <Link className="pt-shell-link" to="/painel" search={id==="visao-geral"?{}:{secao:id}} activeOptions={{exact:true}}
  aria-current={section===id?"page":undefined} title={caption} aria-label={caption} onClick={onClick}><Icon className="pt-shell-icon" aria-hidden="true"/><span className="ka-text pt-shell-text">{caption}</span></Link>;
}
function MerchantNavigation({section,ready,previewHref,mode,onClick}:{section:Section;ready?:boolean;previewHref:string;mode:SalesMode;onClick?:()=>void}){
 const prefix=useId(),selected=groupFor(section,mode),current=primaryNavigationSection(section,mode);
 const [open,setOpen]=useState<string[]>(()=>selected?[selected]:[]);
 useEffect(()=>{setOpen(selected?[selected]:[]);},[selected]);
 function toggle(id:string){setOpen(current=>current.includes(id)?current.filter(x=>x!==id):[id]);}
 return <nav aria-label="Operação da loja" className="merchant-topic-nav pt-shell-nav-list">
  <div className="ka-group merchant-nav-group pt-shell-group"><span className="ka-label merchant-nav-label pt-shell-label">Início</span>
   <SectionLink id="visao-geral" section={current} previewHref={previewHref} onClick={onClick}/></div>
  {ready&&visibleGroups(mode).map(group=>{const Icon=group.icon,expanded=open.includes(group.id);
   return <div className="ka-group merchant-nav-group merchant-topic pt-shell-group" key={group.id}>
    <button type="button" className="merchant-topic-toggle pt-shell-link pt-shell-group-toggle" aria-expanded={expanded} aria-label={group.label} title={group.label}
     aria-controls={prefix+"-"+group.id} data-active={selected===group.id} onClick={()=>toggle(group.id)}>
     <Icon className="pt-shell-icon" aria-hidden="true"/><span className="ka-text pt-shell-text">{group.label}</span><ChevronDown className="merchant-topic-chevron pt-shell-chevron" aria-hidden="true"/>
    </button>
    <div className="merchant-topic-items pt-shell-items" id={prefix+"-"+group.id} hidden={!expanded}>{group.items.map(id=><SectionLink key={id} id={id} label={id==="configurar-loja"?sectionLabel(id,mode):undefined} section={current} previewHref={previewHref} onClick={onClick}/>)}</div>
   </div>;
  })}
 </nav>;
}
function MerchantQuickSearch({mode,ready}:{mode:SalesMode;ready?:boolean}){
 const [query,setQuery]=useState("");const field=useRef<HTMLInputElement>(null);const navigate=useNavigate();
 const allowed:Section[]=ready?["visao-geral",...visibleGroups(mode).flatMap(g=>g.items).filter(id=>id!=="previa")]:["visao-geral"];
 const normalize=(value:string)=>value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
 const matches=query.trim()?allowed.filter(id=>normalize(sectionLabel(id,mode)).includes(normalize(query.trim()))).slice(0,8):[];
 useEffect(()=>{const handle=(event:KeyboardEvent)=>{if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==="k"&&field.current?.getClientRects().length){event.preventDefault();field.current.focus();}};window.addEventListener("keydown",handle);return()=>window.removeEventListener("keydown",handle);},[]);
 return <form className="pt-shell-search" role="search" aria-label="Navegação por seções do painel" data-admin-search onSubmit={event=>{event.preventDefault();const id=matches[0];if(id){setQuery("");void navigate({to:"/painel",search:id==="visao-geral"?{}:{secao:id}});}}} onKeyDown={event=>{if(event.key==="Escape")setQuery("");}}>
  <Search className="pt-shell-search-icon" size={20} aria-hidden="true"/><input className="pt-shell-search-input" ref={field} aria-label="Buscar no painel" placeholder="Buscar no painel..." value={query} onChange={event=>setQuery(event.target.value)}/><kbd className="pt-shell-search-key" aria-hidden="true">Ctrl K</kbd>
  {query.trim()&&<div className="pt-shell-search-results" data-admin-search-results>{matches.length?matches.map(id=><Link className="pt-shell-search-result" key={id} to="/painel" search={id==="visao-geral"?{}:{secao:id}} onClick={()=>setQuery("")}>{sectionLabel(id,mode)}</Link>):<p role="status">Nenhuma seção encontrada.</p>}</div>}
 </form>;
}
/** Single visual authority for the merchant panel.
 * Commercial status gates navigation and actions, never the shell.
 * Onboarding progress stays in ShopEditor and must not select a second layout. */
export function Workspace({section,ready,storefrontHref,signOut,children,mode="catalog",headerContent,accountIdentity}:{
 section:Section;ready?:boolean;storefrontHref?:string;signOut?:()=>void;children:ReactNode;mode?:SalesMode;headerContent?:ReactNode;accountIdentity?:ReactNode;
}){
 const previewHref=storefrontHref??"/painel?secao=previa";
 const allowed=new Set<Section>(ready?["visao-geral",...visibleGroups(mode).flatMap(group=>group.items)]:["visao-geral"]);
 const tabs=(["visao-geral","produtos","pedidos","faturamento"] as const).filter(id=>allowed.has(id));
 const current=primaryNavigationSection(section,mode);
 const mobileTabs=tabs.map(id=>{
   const item=sections.find(s=>s.id===id)!;
   const label=id==="visao-geral"?"Início":id==="faturamento"?"Finanças":item.label;
   return <Link className="pt-shell-tab" key={id} to="/painel" search={id==="visao-geral"?{}:{secao:id}} activeOptions={{exact:true,includeSearch:true}} data-shell-tab data-active={current===id} aria-current={current===id?"page":undefined}><MobileTabLabel icon={item.icon} label={label}/></Link>;
 });
 return <AdminShell kind="merchant" mobileTabs={mobileTabs} moreActive={!tabs.some(id=>id===current)} immersive={ready&&section==="ia"} title={sectionLabel(section,mode)} headerContent={headerContent} accountIdentity={accountIdentity} headerAction={ready&&section==="visao-geral"?<Link className="pt-shell-header-action" to="/painel" search={{secao:"produtos",novo:true}}><Plus className="pt-shell-icon" aria-hidden="true"/>Novo produto</Link>:undefined} quickSearch={<MerchantQuickSearch mode={mode} ready={ready}/>}
  navigation={<MerchantNavigation section={section} ready={ready} mode={mode} previewHref={previewHref}/>}
  account={<nav className="pt-shell-nav-list" aria-label="Conta"><a className="pt-shell-link" href="/conta"><UserRound className="pt-shell-icon" aria-hidden="true"/><span className="ka-text pt-shell-text">Minha conta</span></a>{signOut&&<button className="pt-shell-link" type="button" onClick={signOut}><LogOut className="pt-shell-icon" aria-hidden="true"/><span className="ka-text pt-shell-text">Sair da conta</span></button>}</nav>}>
  <div className="merchant-content" data-dashboard-active={ready&&section==="visao-geral"?true:undefined}>{children}</div>
 </AdminShell>;
}

const routeNames:Record<string,string>={"/control":"Administração","/conta":"Minha conta","/onboarding":"Configurar sua loja","/acesso":"Acessar conta","/confirmar-email":"Confirmar e-mail","/recuperar-senha":"Recuperar senha","/revenda":"Cadastrar loja","/revenda-entrada":"Abrir painel","/privacidade/solicitacoes":"Solicitações de privacidade"};
export function isAdminDocument(path:string){return path==="/painel"||Object.hasOwn(routeNames,path);}
export function AdminRoutePending(){
 const location=useLocation(),path=location.pathname;
 const section=new URLSearchParams(location.searchStr).get("secao");
 const title=path==="/painel"?(section==="configuracao"?"Aparência":sections.find(s=>s.id===section)?.label??"Visão geral"):(routeNames[path]??"Minha conta");
 return <AdminLoading full rail={path==="/painel"||path==="/control"} title={title} label="Preparando seu acesso"/>;
}
