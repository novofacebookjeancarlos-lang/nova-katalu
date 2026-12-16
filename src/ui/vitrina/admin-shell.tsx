import * as Dialog from "@radix-ui/react-dialog";
import {Children,isValidElement,useEffect,useRef,useState,type ReactNode} from "react";
import {Ellipsis,Menu,PanelLeftOpen,X} from "lucide-react";
import {BrandLink} from "../../components/brand-link";
import {brand} from "../../lib/brand";
import {PlatformSupportLink} from "../../components/platform-support-link";
import type {LucideIcon} from "lucide-react";
import "./admin-shell.css";

export function MobileTabLabel({icon:Icon,label}:{icon:LucideIcon;label:string}){
 return <><Icon className="pt-shell-tab-icon" size={22} strokeWidth={1.8} aria-hidden="true"/><span className="pt-shell-tab-label">{label}</span></>;
}
export function AdminShell({kind,title,navigation,account,children,immersive=false,headerContent,quickSearch,mobileTabs,moreActive=false,headerAction,accountIdentity}:{kind:"merchant"|"control";title:string;navigation:ReactNode;account:ReactNode;children:ReactNode;immersive?:boolean;headerContent?:ReactNode;quickSearch?:ReactNode;mobileTabs?:ReactNode;moreActive?:boolean;headerAction?:ReactNode;accountIdentity?:ReactNode}){

 const [collapsed,setCollapsed]=useState(false),[mobile,setMobile]=useState(false);
 const menu=useRef<HTMLButtonElement>(null);
 const opener=useRef<HTMLButtonElement|null>(null);
 const [keyboard,setKeyboard]=useState(false),[compactViewport,setCompactViewport]=useState(false);
 const openMenu=(button:HTMLButtonElement)=>{opener.current=button;setMobile(true);};
 const page=useRef<HTMLDivElement>(null);
 useEffect(()=>{if(kind==="merchant"||immersive||!page.current||matchMedia("(prefers-reduced-motion: reduce)").matches||!page.current.animate)return;const animation=page.current.animate([{transform:"translateY(10px)"},{transform:"translateY(0)"}],{duration:440,easing:"cubic-bezier(.16,1,.3,1)"});return()=>animation.cancel();},[title,immersive,kind]);
 useEffect(()=>{try{setCollapsed(localStorage.getItem("katalu:rail:"+kind)==="compact");}catch{}},[kind]);
 useEffect(()=>{
   
   const query=matchMedia(kind==="merchant"?"(max-width: 1023px)":"(max-width: 1279px)");
   const dismiss=()=>{setCompactViewport(query.matches);if(!query.matches)setMobile(false);};
   dismiss();
   query.addEventListener("change",dismiss);
   return()=>query.removeEventListener("change",dismiss);
 },[kind]);
 useEffect(()=>{
   const viewport=window.visualViewport;
   const compact=matchMedia(kind==="merchant"?"(max-width: 1023px)":"(max-width: 1279px)");
   const touch=matchMedia("(pointer: coarse)");
   const update=()=>{
     let el=document.activeElement;
     if(kind==="merchant")while(el?.shadowRoot?.activeElement)el=el.shadowRoot.activeElement;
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
 const href=kind==="control"?"/control":"/painel";
 const merchant=kind==="merchant";
 const skin=(legacy:string,modern:string)=>merchant?modern:legacy;
 const logo=()=>merchant?<a className="pt-shell-logo" href={href}><img className="pt-shell-logo-image" src={brand.logo} alt={brand.name} width={640} height={224}/></a>:<BrandLink href={href}/>;
 const tabs=Children.toArray(mobileTabs);const currentTab=tabs.findIndex(tab=>isValidElement<{"data-active"?:boolean}>(tab)&&tab.props["data-active"]===true);
 const indicatorIndex=mobile||moreActive||currentTab<0?tabs.length:currentTab;
 const toggleRail=()=>{setCollapsed(!collapsed);try{localStorage.setItem("katalu:rail:"+kind,collapsed?"full":"compact");}catch{}};
 return <div className={skin("katalu-admin","ui-root pt-shell")} data-kind={kind} data-admin-appearance={merchant?undefined:"tailadmin"} data-immersive={immersive || undefined} data-collapsed={collapsed} data-mobile={mobile} data-shell-keyboard={keyboard||undefined} data-shell-compact={merchant?compactViewport:undefined}>
 <a className={skin("ka-skip","pt-shell-skip")} href="#katalu-main">Pular para conteúdo</a>
 <header className={skin("ka-mobile","pt-shell-header")} data-shell-header={kind}>
   <button className={merchant?"pt-shell-mobile-toggle pt-shell-control":undefined} data-shell-mobile-toggle type="button" ref={menu} aria-label="Menu" aria-expanded={mobile} aria-haspopup="dialog" onClick={event=>mobile?setMobile(false):openMenu(event.currentTarget)}>{mobile?<X size={22}/>:<Menu size={22}/>}</button>
   <button className={merchant?"pt-shell-desktop-toggle pt-shell-control":undefined} data-shell-desktop-toggle type="button" aria-label={collapsed?"Expandir menu":"Recolher menu"} aria-expanded={!collapsed} onClick={toggleRail}>{collapsed?<PanelLeftOpen size={22}/>:<Menu size={22}/>}</button>
   <span className={merchant?"pt-shell-mobile-brand":undefined} data-shell-mobile-brand>{logo()}</span>
   {quickSearch&&<div className={merchant?"pt-shell-search-slot":undefined} data-shell-search-slot>{quickSearch}</div>}
   <div className={merchant?"pt-shell-header-content":undefined} data-shell-header-content>{headerAction}{headerContent}{merchant?<a className="pt-shell-account-avatar" data-shell-account-link href="/conta" aria-label="Abrir minha conta"><span aria-hidden="true">K</span></a>:<span>Control</span>}</div>
   {merchant&&<details className="pt-shell-mobile-actions" data-shell-mobile-actions><summary className="pt-shell-control" aria-label="Opções da conta e loja"><Ellipsis size={22} aria-hidden="true"/></summary><div className="pt-shell-action-popover">{accountIdentity}{headerContent}<a className="pt-shell-link" data-shell-account-link href="/conta">Minha conta</a></div></details>}
 </header>
 <aside className={skin("ka-rail","pt-shell-rail")} id={merchant?"pt-shell-rail":"ka-rail"} data-shell-rail={kind}><div className={skin("ka-rail-head","pt-shell-rail-head")}>{logo()}<a className={merchant?"pt-shell-compact-logo":undefined} data-shell-compact-logo href={href} aria-label={merchant?"Katáluu":"Control"}>{merchant?"K":"C"}</a></div>
 {!merchant&&<div className="ka-identity"><span className="ka-mark">{kind==="control"?"C":"K"}</span><span className="ka-text"><strong>{kind==="control"?"Control":"Minha loja"}</strong><small>{kind==="control"?"Administração":"Área do lojista"}</small></span></div>}
 <div className={skin("ka-nav","pt-shell-nav")} onClick={e=>{const target=e.target as HTMLElement;if(target.closest("a"))setMobile(false);if(merchant&&collapsed&&target.closest("button[aria-controls]"))toggleRail();}}>{navigation}</div><div className={skin("ka-account","pt-shell-account")}>{accountIdentity}{account}</div></aside>
 {<Dialog.Root open={mobile} onOpenChange={setMobile}>
   <Dialog.Portal>
     <Dialog.Overlay data-kind={kind} className={skin("ka-menu-backdrop","ui-root pt-shell-backdrop")} />
     <Dialog.Content className={skin("ka-merchant-menu","ui-root pt-shell-sheet")} data-shell-menu data-kind={kind} data-admin-appearance={merchant?undefined:"tailadmin"} onCloseAutoFocus={event=>{event.preventDefault();const target=opener.current?.isConnected&&opener.current.getClientRects().length?opener.current:menu.current;target?.focus({preventScroll:true});}}>
       <div className={skin("ka-menu-heading","pt-shell-sheet-heading")}>
         <Dialog.Title className={merchant?"pt-shell-sheet-title":undefined}>{kind==="control"?"Navegação administrativa":"Navegação da loja"}</Dialog.Title>
         <Dialog.Close className={merchant?"pt-shell-control":undefined} aria-label="Fechar menu"><X aria-hidden="true" size={19}/></Dialog.Close>
       </div>
       <Dialog.Description className={merchant?"ui-sr-only":"sr-only"}>{kind==="control"?"Acesse as áreas administrativas e sua conta.":"Acesse sua operação, configurações e conta."}</Dialog.Description>
       <div className={skin("ka-nav","pt-shell-nav")} onClick={event=>{if((event.target as HTMLElement).closest("a"))setMobile(false);}}>{navigation}</div>
       <div className={skin("ka-account","pt-shell-account")}>{account}</div>
       {mobileTabs&&<div className={merchant?"pt-shell-support":undefined} data-shell-mobile-support><PlatformSupportLink mobile foundation={merchant} className={merchant?"pt-shell-support-link":undefined}/></div>}
     </Dialog.Content>
   </Dialog.Portal>
 </Dialog.Root>}
 <main className={skin("ka-main","pt-shell-main")} data-shell-main={kind} id="katalu-main" tabIndex={-1}><div className={skin("ka-page","pt-shell-page")} ref={page}>{children}</div></main>
 {mobileTabs&&<nav className={merchant?"pt-shell-bottom":undefined} data-count={merchant?tabs.length+1:undefined} data-shell-bottom aria-label={merchant?"Atalhos do painel":"Atalhos do Control"}>{merchant&&<span className="pt-shell-indicator" data-index={indicatorIndex} aria-hidden="true"/>}{mobileTabs}<button className={merchant?"pt-shell-tab":undefined} type="button" data-shell-tab data-active={moreActive||mobile} aria-label="Mais opções" aria-haspopup="dialog" aria-expanded={mobile} onClick={event=>openMenu(event.currentTarget)}><MobileTabLabel icon={Ellipsis} label="Mais"/></button></nav>}</div>;
}
