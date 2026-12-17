import { useEffect, useId, useRef, useState } from "react";
import criticalTokens from "../tokens.css?url";
import criticalLayout from "./layout.css?url";
import criticalShell from "./admin-shell.css?url";
import criticalSurface from "../primitives/surface.css?url";
import criticalReset from "../reset.css?url";
import type { ReactNode, InputHTMLAttributes } from "react";
import { Button } from "../primitives/button";
import { Search, CircleCheck, CircleAlert, Info, X } from "lucide-react";
import { Input } from "../primitives/form";
export function PageHeader({title,description,action}:{title:string;description?:string;action?:ReactNode}){
  return <header className="pt-page-header"><div className="pt-page-copy"><h1 className="pt-page-title">{title}</h1>{description&&<p>{description}</p>}</div>{action&&<div className="pt-page-action">{action}</div>}</header>;
}
export function SearchField({label,...props}:InputHTMLAttributes<HTMLInputElement>&{label:string}){
  return <label className="pt-search"><Search className="pt-search-icon" aria-hidden="true"/><span className="ui-sr-only">{label}</span><Input {...props} type="search"/></label>;
}
export function FilterBar({children}:{children:ReactNode}){return <div className="pt-filter-bar">{children}</div>;}
export function Stack({children}:{children:ReactNode}){return <div className="pt-stack">{children}</div>;}

export type Destination={id:string;label:string;icon:ReactNode};
export function Navigation({items,active,onChange,label}:{items:readonly Destination[];active:string;onChange:(id:string)=>void;label:string}){
  return <nav className="pt-navigation" aria-label={label}>{items.map(item=><Button key={item.id} aria-current={item.id===active?"page":undefined} className="pt-nav-item" onClick={()=>onChange(item.id)}>{item.icon}<span className="pt-nav-label">{item.label}</span></Button>)}</nav>;
}

export function AdminLoading({title,label="Carregando informações",full=false,rail=false}:{title:string;label?:string;full?:boolean;rail?:boolean}){
 const variant=title==="Aparência"?"editor":title==="Visão geral"||title==="Administração"?"dashboard":rail||!full?"list":"form";
 const content=<><h1 className="pt-boot-title">{title}</h1><span role="status" aria-label={label}/><div className="pt-boot-grid" data-variant={variant} aria-hidden="true">{[0,1,2,3].map(i=><div className="pt-boot-card" key={i}><span className="pt-boot-line"/><span className="pt-boot-line" data-short="true"/></div>)}</div><div className="pt-boot-panel" aria-hidden="true">{[0,1,2].map(i=><span className="pt-boot-line" key={i} data-short={i===0}/>)}</div></>;
 if(!full)return <section className="pt-boot-inner" data-admin-loading aria-busy="true">{content}</section>;
 return <div className="ui-root"><div className="pt-boot" data-admin-boot data-rail={rail} aria-busy="true"><header className="pt-boot-head"><img className="pt-boot-logo" src="/brand/katalu-horizontal.webp" width="112" height="32" alt="Katálu"/></header>{rail&&<aside className="pt-boot-rail" aria-hidden="true">{[0,1,2,3,4,5].map(i=><span className="pt-boot-line" key={i}/>)}</aside>}<main className="pt-boot-content">{content}</main></div></div>;
}

let interReady:Promise<FontFace>|undefined;
function prepareInter(){
 if(typeof document==="undefined"||typeof FontFace==="undefined"||interReady)return;
 const face=new FontFace("Inter",'url("/fonts/inter-variable.woff2") format("woff2")',{weight:"100 900",style:"normal",display:"swap"});
 document.fonts.add(face);
 interReady=face.load();
 void interReady.catch(()=>{document.fonts.delete(face);interReady=undefined;});
}
/** Render-blocking critical styles are present in the server document, not injected after hydration. */
export function AdminCriticalLinks({merchant=false}:{merchant?:boolean}={}){
 useEffect(()=>{prepareInter();},[]);
 return <><link data-admin-critical rel="stylesheet" blocking="render" href={criticalTokens}/><link data-admin-critical rel="stylesheet" blocking="render" href={criticalLayout}/>{merchant&&<><link data-admin-critical rel="stylesheet" blocking="render" href={criticalReset}/><link data-admin-critical rel="stylesheet" blocking="render" href={criticalShell}/><link data-admin-critical rel="stylesheet" blocking="render" href={criticalSurface}/></>}<link rel="preload" href="/fonts/inter-variable.woff2" as="font" type="font/woff2" crossOrigin="anonymous"/></>;
}

export function EntityIdentity({image,children,description}:{image:ReactNode;children:ReactNode;description?:ReactNode}){
 return <span className="pt-entity"><span className="pt-entity-thumb" aria-hidden="true">{image}</span><span className="pt-entity-copy"><strong>{children}</strong>{description&&<small className="pt-entity-caption">{description}</small>}</span></span>;
}
export function WorkspaceActions({children}:{children:ReactNode}){return <div className="pt-workspace-actions">{children}</div>;}
export function WorkspaceForm({children,...props}:React.FormHTMLAttributes<HTMLFormElement>){return <form {...props} className="pt-workspace-form">{children}</form>;}
export function ActionMenu({label,children}:{label:string;children:ReactNode}){
 const id=useId(),trigger=useRef<HTMLButtonElement>(null),panel=useRef<HTMLDivElement>(null);
 const [open,setOpen]=useState(false);
 function close(restore=false){
  if(panel.current?.matches(":popover-open"))panel.current.hidePopover();
  if(restore)trigger.current?.focus({preventScroll:true});
 }
 function position(){
  const anchor=trigger.current,menu=panel.current;
  if(!anchor||!menu?.matches(":popover-open"))return;
  const bounds=anchor.getBoundingClientRect(),size=menu.getBoundingClientRect();
  const gap=parseFloat(getComputedStyle(menu).getPropertyValue("--ui-space-2"))||8;
  const width=document.documentElement.clientWidth,height=document.documentElement.clientHeight;
  const left=Math.max(gap,Math.min(bounds.right-size.width,width-size.width-gap));
  const below=bounds.bottom+gap,above=bounds.top-gap-size.height;
  const top=Math.max(gap,Math.min(below+size.height<=height-gap?below:above,height-size.height-gap));
  menu.style.left=left+"px";menu.style.top=top+"px";
 }
 useEffect(()=>{
  if(!open)return;
  const dismiss=(event:Event)=>{if(!event.composedPath().includes(panel.current!))close();};
  window.addEventListener("scroll",dismiss,true);window.addEventListener("resize",dismiss);
  return()=>{window.removeEventListener("scroll",dismiss,true);window.removeEventListener("resize",dismiss);};
 },[open]);
 return <div className="pt-action-menu">
  <button ref={trigger} type="button" className="pt-action-trigger" aria-label={label} aria-controls={id} aria-expanded={open} onClick={event=>{
    const menu=panel.current;if(!menu)return;
    if(menu.matches(":popover-open")){close(true);return;}
    menu.showPopover();position();setOpen(true);
    if(event.detail===0)menu.querySelector<HTMLElement>("button:not(:disabled),a[href]")?.focus({preventScroll:true});
  }}><span aria-hidden="true">•••</span></button>
  <div ref={panel} id={id} popover="auto" className="pt-action-content" role="group" aria-label={label} onToggle={()=>setOpen(panel.current?.matches(":popover-open")??false)} onKeyDown={event=>{if(event.key==="Escape"){event.preventDefault();event.stopPropagation();close(true);}}} onClick={event=>{if((event.target as Element).closest("button:not(:disabled),a[href]"))close(true);}}>{children}</div>
 </div>;
}

export function MerchantNoticeStack({notices,dismiss}:{notices:readonly {id:number;kind:"success"|"error"|"info";message:string}[];dismiss:(id:number)=>void}){
 return <div className="ui-root pt-feedback-stack" role="region" aria-label="Notificações">
  {notices.map(({id,kind,message})=>{const Icon=kind==="success"?CircleCheck:kind==="error"?CircleAlert:Info;return <div className="pt-feedback-notice" key={id} data-kind={kind}>
   <Icon className="pt-feedback-icon" aria-hidden="true"/>
   <div className="pt-feedback-copy" role={kind==="error"?"alert":"status"}><strong className="pt-feedback-title">{kind==="success"?"Tudo certo!":kind==="error"?"Atenção":"Informação"}</strong><p className="pt-feedback-message">{message}</p></div>
   <button className="pt-feedback-dismiss" type="button" aria-label="Fechar notificação" onClick={()=>dismiss(id)}><X className="pt-feedback-icon" aria-hidden="true"/></button>
  </div>;})}
 </div>;
}

