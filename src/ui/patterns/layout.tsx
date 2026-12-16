import { useEffect } from "react";
import criticalTokens from "../tokens.css?url";
import criticalLayout from "./layout.css?url";
import type { ReactNode, InputHTMLAttributes } from "react";
import { Button } from "../primitives/button";
import { Search } from "lucide-react";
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
 const content=<><h1 className="pt-boot-title">{title}</h1><p className="pt-boot-status" role="status">{label}…</p><div className="pt-boot-grid" data-variant={variant} aria-hidden="true">{[0,1,2,3].map(i=><div className="pt-boot-card" key={i}><span className="pt-boot-line"/><span className="pt-boot-line" data-short="true"/></div>)}</div><div className="pt-boot-panel" aria-hidden="true">{[0,1,2].map(i=><span className="pt-boot-line" key={i} data-short={i===0}/>)}</div></>;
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
export function AdminCriticalLinks(){
 useEffect(()=>{prepareInter();},[]);
 return <><link data-admin-critical rel="stylesheet" blocking="render" href={criticalTokens}/><link data-admin-critical rel="stylesheet" blocking="render" href={criticalLayout}/><link rel="preload" href="/fonts/inter-variable.woff2" as="font" type="font/woff2" crossOrigin="anonymous"/></>;
}

export function EntityIdentity({image,children,description}:{image:ReactNode;children:ReactNode;description?:ReactNode}){
 return <span className="pt-entity"><span className="pt-entity-thumb" aria-hidden="true">{image}</span><span className="pt-entity-copy"><strong>{children}</strong>{description&&<small className="pt-entity-caption">{description}</small>}</span></span>;
}
export function WorkspaceActions({children}:{children:ReactNode}){return <div className="pt-workspace-actions">{children}</div>;}
export function WorkspaceForm({children,...props}:React.FormHTMLAttributes<HTMLFormElement>){return <form {...props} className="pt-workspace-form">{children}</form>;}
export function ActionMenu({label,children}:{label:string;children:ReactNode}){
 return <details className="pt-action-menu" onKeyDown={event=>{if(event.key==="Escape"&&event.currentTarget.open){event.preventDefault();event.stopPropagation();event.currentTarget.open=false;event.currentTarget.querySelector("summary")?.focus();}}}><summary className="pt-action-trigger" aria-label={label}><span aria-hidden="true">•••</span></summary><div className="pt-action-content" onClick={event=>{if((event.target as HTMLElement).closest("button:not(:disabled)")){const details=event.currentTarget.parentElement;details?.removeAttribute("open");details?.querySelector("summary")?.focus();}}}>{children}</div></details>;
}
