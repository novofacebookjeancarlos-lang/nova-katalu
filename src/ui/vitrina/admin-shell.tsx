import * as Dialog from "@radix-ui/react-dialog";
import {useEffect,useRef,useState,type ReactNode} from "react";
import {Ellipsis,Menu,PanelLeftOpen,X} from "lucide-react";
import {BrandLink} from "../../components/brand-link";
import {PlatformSupportLink} from "../../components/platform-support-link";
import type {LucideIcon} from "lucide-react";
import "./admin-shell.css";
import "../tokens.css";
export function MobileTabLabel({icon:Icon,label}:{icon:LucideIcon;label:string}){
 return <><Icon size={22} strokeWidth={1.8} aria-hidden="true"/><span>{label}</span></>;
}
export function AdminShell({kind,title,navigation,account,children,immersive=false,headerContent,quickSearch,mobileTabs,moreActive=false}:{kind:"merchant"|"control";title:string;navigation:ReactNode;account:ReactNode;children:ReactNode;immersive?:boolean;headerContent?:ReactNode;quickSearch?:ReactNode;mobileTabs?:ReactNode;moreActive?:boolean}){

 const [collapsed,setCollapsed]=useState(false),[mobile,setMobile]=useState(false);
 const menu=useRef<HTMLButtonElement>(null);
 const opener=useRef<HTMLButtonElement|null>(null);
 const [keyboard,setKeyboard]=useState(false);
 const openMenu=(button:HTMLButtonElement)=>{opener.current=button;setMobile(true);};
 const page=useRef<HTMLDivElement>(null);
 useEffect(()=>{if(immersive||!page.current||matchMedia("(prefers-reduced-motion: reduce)").matches||!page.current.animate)return;const animation=page.current.animate([{transform:"translateY(10px)"},{transform:"translateY(0)"}],{duration:440,easing:"cubic-bezier(.16,1,.3,1)"});return()=>animation.cancel();},[title,immersive]);
 useEffect(()=>{try{setCollapsed(localStorage.getItem("katalu:rail:"+kind)==="compact");}catch{}},[kind]);
 useEffect(()=>{
   
   const query=matchMedia(kind==="merchant"?"(max-width: 1023px)":"(max-width: 1279px)");
   const dismiss=()=>{if(!query.matches)setMobile(false);};
   query.addEventListener("change",dismiss);
   return()=>query.removeEventListener("change",dismiss);
 },[kind]);
 useEffect(()=>{
   const viewport=window.visualViewport;
   const compact=matchMedia(kind==="merchant"?"(max-width: 1023px)":"(max-width: 1279px)");
   const touch=matchMedia("(pointer: coarse)");
   const update=()=>{
     const el=document.activeElement;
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
 const toggleRail=()=>{setCollapsed(!collapsed);try{localStorage.setItem("katalu:rail:"+kind,collapsed?"full":"compact");}catch{}};
 return <div className={merchant?"katalu-admin ui-root":"katalu-admin"} data-kind={kind} data-admin-appearance="tailadmin" data-immersive={immersive || undefined} data-collapsed={collapsed} data-mobile={mobile} data-shell-keyboard={keyboard||undefined}>
 <a className="ka-skip" href="#katalu-main">Pular para conteúdo</a>
 <header className="ka-mobile" data-shell-header={kind}>
   <button data-shell-mobile-toggle type="button" ref={menu} aria-label="Menu" aria-expanded={mobile} aria-haspopup="dialog" onClick={event=>mobile?setMobile(false):openMenu(event.currentTarget)}>{mobile?<X size={22}/>:<Menu size={22}/>}</button>
   <button data-shell-desktop-toggle type="button" aria-label={collapsed?"Expandir menu":"Recolher menu"} aria-expanded={!collapsed} onClick={toggleRail}>{collapsed?<PanelLeftOpen size={22}/>:<Menu size={22}/>}</button>
   <span data-shell-mobile-brand><BrandLink href={href}/></span>
   {quickSearch&&<div data-shell-search-slot>{quickSearch}</div>}
   <div data-shell-header-content>{headerContent}{merchant?<a data-shell-account-link href="/conta" aria-label="Abrir minha conta"><span aria-hidden="true">K</span></a>:<span>Control</span>}</div>
   {merchant&&<details data-shell-mobile-actions><summary aria-label="Opções da conta e loja"><Ellipsis size={22} aria-hidden="true"/></summary><div>{headerContent}<a data-shell-account-link href="/conta">Minha conta</a></div></details>}
 </header>
 <aside className="ka-rail" id="ka-rail" data-shell-rail={kind}><div className="ka-rail-head"><BrandLink href={href}/><a data-shell-compact-logo href={href} aria-label={merchant?"Katáluu":"Control"}>{merchant?"K":"C"}</a></div>
 {!merchant&&<div className="ka-identity"><span className="ka-mark">{kind==="control"?"C":"K"}</span><span className="ka-text"><strong>{kind==="control"?"Control":"Minha loja"}</strong><small>{kind==="control"?"Administração":"Área do lojista"}</small></span></div>}
 <div className="ka-nav" onClick={e=>{const target=e.target as HTMLElement;if(target.closest("a"))setMobile(false);if(merchant&&collapsed&&target.closest("button[aria-controls]"))toggleRail();}}>{navigation}</div><div className="ka-account">{account}</div></aside>
 {<Dialog.Root open={mobile} onOpenChange={setMobile}>
   <Dialog.Portal>
     <Dialog.Overlay className="ka-menu-backdrop" />
     <Dialog.Content className={merchant?"ka-merchant-menu ui-root":"ka-merchant-menu"} data-shell-menu data-kind={kind} data-admin-appearance="tailadmin" onCloseAutoFocus={event=>{event.preventDefault();const target=opener.current?.isConnected&&opener.current.getClientRects().length?opener.current:menu.current;target?.focus({preventScroll:true});}}>
       <div className="ka-menu-heading">
         <Dialog.Title>{kind==="control"?"Navegação administrativa":"Navegação da loja"}</Dialog.Title>
         <Dialog.Close aria-label="Fechar menu"><X aria-hidden="true" size={19}/></Dialog.Close>
       </div>
       <Dialog.Description className="sr-only">{kind==="control"?"Acesse as áreas administrativas e sua conta.":"Acesse sua operação, configurações e conta."}</Dialog.Description>
       <div className="ka-nav" onClick={event=>{if((event.target as HTMLElement).closest("a"))setMobile(false);}}>{navigation}</div>
       <div className="ka-account">{account}</div>
       {mobileTabs&&<div data-shell-mobile-support><PlatformSupportLink mobile /></div>}
     </Dialog.Content>
   </Dialog.Portal>
 </Dialog.Root>}
 <main className="ka-main" data-shell-main={kind} id="katalu-main" tabIndex={-1}><div className="ka-page" ref={page}>{children}</div></main>
 {mobileTabs&&<nav data-shell-bottom aria-label={merchant?"Atalhos do painel":"Atalhos do Control"}>{mobileTabs}<button type="button" data-shell-tab data-active={moreActive||mobile} aria-label="Mais opções" aria-haspopup="dialog" aria-expanded={mobile} onClick={event=>openMenu(event.currentTarget)}><MobileTabLabel icon={Ellipsis} label="Mais"/></button></nav>}</div>;
}
