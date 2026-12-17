import {LogOut,UserRound,ChevronDown,Search,Plus} from "lucide-react";
import {useEffect,useState,useId,useRef,type ReactNode} from "react";
import {Link,useNavigate,useLocation} from "@tanstack/react-router";
import * as Dialog from "@radix-ui/react-dialog";
import {Children,isValidElement} from "react";
import {Ellipsis,Menu,PanelLeftOpen,X,type LucideIcon} from "lucide-react";
import {brand} from "../../lib/brand";
import {PlatformSupportLink} from "../platform-support-link";
import type {SalesMode} from "../../lib/catalog";
import {sections,visibleGroups,primaryNavigationSection,groupFor,sectionLabel,type Section} from "./navigation-model";
import "../../ui";
import {AdminLoading} from "../../ui/patterns/layout";
export {sections,type Section} from "./navigation-model";

function SectionLink({id,section,previewHref,onClick,label}:{id:Section;section:Section;previewHref:string;onClick?:()=>void;label?:string}){
 const item=sections.find(s=>s.id===id)!;const Icon=item.icon;const caption=label??item.label;
 if(id==="previa")return <a className="pt-shell-link" href={previewHref} target="_blank" rel="noopener noreferrer" title={caption} aria-label={caption} onClick={onClick}><Icon className="pt-shell-icon" aria-hidden="true"/><span className="pt-shell-text">{caption}</span></a>;
 return <Link className="pt-shell-link" to="/painel" search={id==="visao-geral"?{}:{secao:id}} activeOptions={{exact:true}}
  aria-current={section===id?"page":undefined} title={caption} aria-label={caption} onClick={onClick}><Icon className="pt-shell-icon" aria-hidden="true"/><span className="pt-shell-text">{caption}</span></Link>;
}
function MerchantNavigation({section,ready,previewHref,mode,onClick}:{section:Section;ready?:boolean;previewHref:string;mode:SalesMode;onClick?:()=>void}){
 const prefix=useId(),selected=groupFor(section,mode),current=primaryNavigationSection(section,mode);
 const [open,setOpen]=useState<string[]>(()=>selected?[selected]:[]);
 useEffect(()=>{setOpen(selected?[selected]:[]);},[selected]);
 function toggle(id:string){setOpen(current=>current.includes(id)?current.filter(x=>x!==id):[id]);}
 return <nav aria-label="Operação da loja" className="pt-shell-nav-list">
  <div className="pt-shell-group"><span className="pt-shell-label">Início</span>
   <SectionLink id="visao-geral" section={current} previewHref={previewHref} onClick={onClick}/></div>
  {ready&&visibleGroups(mode).map(group=>{const Icon=group.icon,expanded=open.includes(group.id);
   return <div className="pt-shell-group" key={group.id}>
    <button type="button" className="pt-shell-link pt-shell-group-toggle" aria-expanded={expanded} aria-label={group.label} title={group.label}
     aria-controls={prefix+"-"+group.id} data-active={selected===group.id} onClick={()=>toggle(group.id)}>
     <Icon className="pt-shell-icon" aria-hidden="true"/><span className="pt-shell-text">{group.label}</span><ChevronDown className="pt-shell-chevron" aria-hidden="true"/>
    </button>
    <div className="pt-shell-items" id={prefix+"-"+group.id} hidden={!expanded}>{group.items.map(id=><SectionLink key={id} id={id} label={id==="configurar-loja"?sectionLabel(id,mode):undefined} section={current} previewHref={previewHref} onClick={onClick}/>)}</div>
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
 return <MerchantShell mobileTabs={mobileTabs} moreActive={!tabs.some(id=>id===current)} immersive={ready&&section==="ia"} title={sectionLabel(section,mode)} headerContent={headerContent} accountIdentity={accountIdentity} headerAction={ready&&section==="visao-geral"?<Link className="pt-shell-header-action" to="/painel" search={{secao:"produtos",novo:true}}><Plus className="pt-shell-icon" aria-hidden="true"/>Novo produto</Link>:undefined} quickSearch={<MerchantQuickSearch mode={mode} ready={ready}/>}
  navigation={<MerchantNavigation section={section} ready={ready} mode={mode} previewHref={previewHref}/>}
  account={<nav className="pt-shell-nav-list" aria-label="Conta"><a className="pt-shell-link" href="/conta"><UserRound className="pt-shell-icon" aria-hidden="true"/><span className="pt-shell-text">Minha conta</span></a>{signOut&&<button className="pt-shell-link" type="button" onClick={signOut}><LogOut className="pt-shell-icon" aria-hidden="true"/><span className="pt-shell-text">Sair da conta</span></button>}</nav>}>
  <div className="pt-shell-content" data-dashboard-active={ready&&section==="visao-geral"?true:undefined}>{children}</div>
 </MerchantShell>;
}

const routeNames:Record<string,string>={"/control":"Administração","/conta":"Minha conta","/onboarding":"Configurar sua loja","/acesso":"Acessar conta","/confirmar-email":"Confirmar e-mail","/recuperar-senha":"Recuperar senha","/revenda":"Cadastrar loja","/revenda-entrada":"Abrir painel","/privacidade/solicitacoes":"Solicitações de privacidade"};
export function isAdminDocument(path:string){return path==="/painel"||Object.hasOwn(routeNames,path);}
export function AdminRoutePending(){
 const location=useLocation(),path=location.pathname;
 const section=new URLSearchParams(location.searchStr).get("secao");
 const title=path==="/painel"?(section==="configuracao"?"Aparência":sections.find(s=>s.id===section)?.label??"Visão geral"):(routeNames[path]??"Minha conta");
 return <AdminLoading full rail={path==="/painel"||path==="/control"} title={title} label="Preparando seu acesso"/>;
}

/** Merchant shell: one visual authority, independent of the Control legacy stylesheet. */
function MobileTabLabel({icon:Icon,label}:{icon:LucideIcon;label:string}){
 return <><Icon className="pt-shell-tab-icon" size={22} strokeWidth={1.8} aria-hidden="true"/><span className="pt-shell-tab-label">{label}</span></>;
}
function MerchantShell({title,navigation,account,children,immersive=false,headerContent,quickSearch,mobileTabs,moreActive=false,headerAction,accountIdentity}:{title:string;navigation:ReactNode;account:ReactNode;children:ReactNode;immersive?:boolean;headerContent?:ReactNode;quickSearch?:ReactNode;mobileTabs?:ReactNode;moreActive?:boolean;headerAction?:ReactNode;accountIdentity?:ReactNode}){

 const [collapsed,setCollapsed]=useState(false),[mobile,setMobile]=useState(false);
 const menu=useRef<HTMLButtonElement>(null);
 const opener=useRef<HTMLButtonElement|null>(null);
 const [keyboard,setKeyboard]=useState(false),[compactViewport,setCompactViewport]=useState(false);
 const openMenu=(button:HTMLButtonElement)=>{opener.current=button;setMobile(true);};
 const page=useRef<HTMLDivElement>(null);
 useEffect(()=>{try{setCollapsed(localStorage.getItem("katalu:rail:merchant")==="compact");}catch{}},[]);
 useEffect(()=>{
   
   const query=matchMedia("(max-width: 1023px)");
   const dismiss=()=>{setCompactViewport(query.matches);if(!query.matches)setMobile(false);};
   dismiss();
   query.addEventListener("change",dismiss);
   return()=>query.removeEventListener("change",dismiss);
 },[]);
 useEffect(()=>{
   const viewport=window.visualViewport;
   const compact=matchMedia("(max-width: 1023px)");
   const touch=matchMedia("(pointer: coarse)");
   const update=()=>{
     let el=document.activeElement;
     while(el?.shadowRoot?.activeElement)el=el.shadowRoot.activeElement;
     const editable=el instanceof HTMLElement&&(el.isContentEditable||el.matches("textarea:not([readonly]),input:not([readonly]):not([type=checkbox],[type=radio],[type=button],[type=submit],[type=reset],[type=file],[type=color],[type=range],[type=hidden])"));
     const resized=!!viewport&&window.innerHeight-viewport.height>120&&Math.abs(viewport.scale-1)<.05;
     setKeyboard(compact.matches&&!!editable&&(touch.matches||resized));
   };
   const blur=()=>requestAnimationFrame(update);
   document.addEventListener("focusin",update);document.addEventListener("focusout",blur);
   viewport?.addEventListener("resize",update);window.addEventListener("resize",update);compact.addEventListener("change",update);
   update();
   return()=>{document.removeEventListener("focusin",update);document.removeEventListener("focusout",blur);viewport?.removeEventListener("resize",update);window.removeEventListener("resize",update);compact.removeEventListener("change",update);};
 },[]);
 useEffect(()=>{setMobile(false);},[title]);
 useEffect(()=>{const close=()=>setMobile(false);window.addEventListener("popstate",close);return()=>window.removeEventListener("popstate",close);},[]);
 const href="/painel";
 const logo=()=><a className="pt-shell-logo" href={href}><img className="pt-shell-logo-image" src={brand.logo} alt={brand.name} width={640} height={224}/></a>;
 const tabs=Children.toArray(mobileTabs);const currentTab=tabs.findIndex(tab=>isValidElement<{"data-active"?:boolean}>(tab)&&tab.props["data-active"]===true);
 const indicatorIndex=mobile||moreActive||currentTab<0?tabs.length:currentTab;
 const toggleRail=()=>{setCollapsed(!collapsed);try{localStorage.setItem("katalu:rail:merchant",collapsed?"full":"compact");}catch{}};
 return <div className="ui-root pt-shell" data-kind="merchant" data-immersive={immersive || undefined} data-collapsed={collapsed} data-mobile={mobile} data-shell-keyboard={keyboard||undefined} data-shell-compact={compactViewport}>
 <a className="pt-shell-skip" href="#katalu-main">Pular para conteúdo</a>
 <header className="pt-shell-header" data-shell-header="merchant">
   <button className="pt-shell-mobile-toggle pt-shell-control" data-shell-mobile-toggle type="button" ref={menu} aria-label="Menu" aria-expanded={mobile} aria-haspopup="dialog" onClick={event=>mobile?setMobile(false):openMenu(event.currentTarget)}>{mobile?<X size={22}/>:<Menu size={22}/>}</button>
   <button className="pt-shell-desktop-toggle pt-shell-control" data-shell-desktop-toggle type="button" aria-label={collapsed?"Expandir menu":"Recolher menu"} aria-expanded={!collapsed} onClick={toggleRail}>{collapsed?<PanelLeftOpen size={22}/>:<Menu size={22}/>}</button>
   <span className="pt-shell-mobile-brand" data-shell-mobile-brand>{logo()}</span>
   {quickSearch&&<div className="pt-shell-search-slot" data-shell-search-slot>{quickSearch}</div>}
   <div className="pt-shell-header-content" data-shell-header-content>{headerAction}{headerContent}<a className="pt-shell-account-avatar" data-shell-account-link href="/conta" aria-label="Abrir minha conta"><span aria-hidden="true">K</span></a></div>
   <details className="pt-shell-mobile-actions" data-shell-mobile-actions><summary className="pt-shell-control" aria-label="Opções da conta e loja"><Ellipsis size={22} aria-hidden="true"/></summary><div className="pt-shell-action-popover">{accountIdentity}{headerContent}<a className="pt-shell-link" data-shell-account-link href="/conta">Minha conta</a></div></details>
 </header>
 <aside className="pt-shell-rail" id="pt-shell-rail" data-shell-rail="merchant"><div className="pt-shell-rail-head">{logo()}<a className="pt-shell-compact-logo" data-shell-compact-logo href={href} aria-label="Katáluu">K</a></div>
 <div className="pt-shell-nav" onClick={e=>{const target=e.target as HTMLElement;if(target.closest("a"))setMobile(false);if(collapsed&&target.closest("button[aria-controls]"))toggleRail();}}>{navigation}</div><div className="pt-shell-account">{accountIdentity}{account}</div></aside>
 {<Dialog.Root open={mobile} onOpenChange={setMobile}>
   <Dialog.Portal>
     <Dialog.Overlay data-kind="merchant" className="ui-root pt-shell-backdrop" />
     <Dialog.Content className="ui-root pt-shell-sheet" data-shell-menu data-kind="merchant" onCloseAutoFocus={event=>{event.preventDefault();const target=opener.current?.isConnected&&opener.current.getClientRects().length?opener.current:menu.current;target?.focus({preventScroll:true});}}>
       <div className="pt-shell-sheet-heading">
         <Dialog.Title className="pt-shell-sheet-title">Navegação da loja</Dialog.Title>
         <Dialog.Close className="pt-shell-control" aria-label="Fechar menu"><X aria-hidden="true" size={19}/></Dialog.Close>
       </div>
       <Dialog.Description className="ui-sr-only">Acesse sua operação, configurações e conta.</Dialog.Description>
       <div className="pt-shell-nav" onClick={event=>{if((event.target as HTMLElement).closest("a"))setMobile(false);}}>{navigation}</div>
       <div className="pt-shell-account">{account}</div>
       {mobileTabs&&<div className="pt-shell-support" data-shell-mobile-support><PlatformSupportLink mobile foundation className="pt-shell-support-link"/></div>}
     </Dialog.Content>
   </Dialog.Portal>
 </Dialog.Root>}
 <main className="pt-shell-main" data-shell-main="merchant" id="katalu-main" tabIndex={-1}><div className="pt-shell-page" ref={page}>{children}</div></main>
 {mobileTabs&&<nav className="pt-shell-bottom" data-count={tabs.length+1} data-shell-bottom aria-label="Atalhos do painel"><span className="pt-shell-indicator" data-index={indicatorIndex} aria-hidden="true"/>{mobileTabs}<button className="pt-shell-tab" type="button" data-shell-tab data-active={moreActive||mobile} aria-label="Mais opções" aria-haspopup="dialog" aria-expanded={mobile} onClick={event=>openMenu(event.currentTarget)}><MobileTabLabel icon={Ellipsis} label="Mais"/></button></nav>}</div>;
}
