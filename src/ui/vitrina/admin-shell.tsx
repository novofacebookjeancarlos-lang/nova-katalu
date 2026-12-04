import * as Dialog from "@radix-ui/react-dialog";
import {useEffect,useRef,useState,type ReactNode} from "react";
import {Menu,PanelLeftClose,PanelLeftOpen,X} from "lucide-react";
import {BrandLink} from "../../components/brand-link";
import "./admin-shell.css";
export function AdminShell({kind,title,navigation,account,children,immersive=false}:{kind:"merchant"|"control";title:string;navigation:ReactNode;account:ReactNode;children:ReactNode;immersive?:boolean}){
 const [collapsed,setCollapsed]=useState(false),[mobile,setMobile]=useState(false);
 const menu=useRef<HTMLButtonElement>(null);
 const page=useRef<HTMLDivElement>(null);
 useEffect(()=>{if(immersive||!page.current||matchMedia("(prefers-reduced-motion: reduce)").matches||!page.current.animate)return;const animation=page.current.animate([{transform:"translateY(10px)"},{transform:"translateY(0)"}],{duration:440,easing:"cubic-bezier(.16,1,.3,1)"});return()=>animation.cancel();},[title,immersive]);
 useEffect(()=>{try{setCollapsed(localStorage.getItem("katalu:rail:"+kind)==="compact");}catch{}},[kind]);
 useEffect(()=>{
   
   const query=matchMedia(kind==="control"?"(max-width: 900px)":"(max-width: 760px)");
   const dismiss=()=>{if(!query.matches)setMobile(false);};
   query.addEventListener("change",dismiss);
   return()=>query.removeEventListener("change",dismiss);
 },[kind]);
 const href=kind==="control"?"/control":"/painel";
 return <div className="katalu-admin" data-kind={kind} data-immersive={immersive || undefined} data-collapsed={collapsed} data-mobile={mobile}>
 <a className="ka-skip" href="#katalu-main">Pular para conteúdo</a>
 <header className="ka-mobile"><BrandLink href={href}/><button type="button" ref={menu} aria-label="Menu" aria-expanded={mobile} aria-haspopup="dialog" onClick={()=>setMobile(!mobile)}>{mobile?<X size={19}/>:<Menu size={19}/>} Menu</button></header>
 <aside className="ka-rail" id="ka-rail"><div className="ka-rail-head"><BrandLink href={href}/><button className="ka-collapse" type="button" aria-label={collapsed?"Expandir menu":"Recolher menu"} aria-expanded={!collapsed} onClick={()=>{setCollapsed(!collapsed);try{localStorage.setItem("katalu:rail:"+kind,collapsed?"full":"compact");}catch{}}}>{collapsed?<PanelLeftOpen size={19}/>:<PanelLeftClose size={19}/>}</button></div>
 <div className="ka-identity"><span className="ka-mark">{kind==="control"?"C":"K"}</span><span className="ka-text"><strong>{kind==="control"?"Control":"Minha loja"}</strong><small>{kind==="control"?"Administração":"Área do lojista"}</small></span></div>
 <div className="ka-nav" onClick={e=>{if((e.target as HTMLElement).closest("a"))setMobile(false);}}>{navigation}</div><div className="ka-account">{account}</div></aside>
 {<Dialog.Root open={mobile} onOpenChange={setMobile}>
   <Dialog.Portal>
     <Dialog.Overlay className="ka-menu-backdrop" />
     <Dialog.Content className="ka-merchant-menu" data-kind={kind} onCloseAutoFocus={event=>{event.preventDefault();menu.current?.focus();}}>
       <div className="ka-menu-heading">
         <Dialog.Title>{kind==="control"?"Navegação administrativa":"Navegação da loja"}</Dialog.Title>
         <Dialog.Close aria-label="Fechar menu"><X aria-hidden="true" size={19}/></Dialog.Close>
       </div>
       <Dialog.Description className="sr-only">{kind==="control"?"Acesse as áreas administrativas e sua conta.":"Acesse sua operação, configurações e conta."}</Dialog.Description>
       <div className="ka-nav" onClick={event=>{if((event.target as HTMLElement).closest("a"))setMobile(false);}}>{navigation}</div>
       <div className="ka-account">{account}</div>
     </Dialog.Content>
   </Dialog.Portal>
 </Dialog.Root>}
 <main className="ka-main" id="katalu-main" tabIndex={-1}>{!immersive&&<div className="ka-breadcrumb"><span>{kind==="control"?"Control":"Painel"}</span><span aria-hidden="true">/</span><strong>{title}</strong></div>}<div className="ka-page" ref={page}>{children}</div></main></div>;
}
