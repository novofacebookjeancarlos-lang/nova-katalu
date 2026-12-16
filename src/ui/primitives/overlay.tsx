import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "./button";
export function Dialog({title,open,onClose,busy=false,variant="dialog",description,closeLabel="Fechar",returnFocus,children}:{returnFocus?:HTMLElement|null;closeLabel?:string;description?:string;title:string;open:boolean;onClose:()=>void;busy?:boolean;variant?:"dialog"|"sheet";children:ReactNode}){
  const ref=useRef<HTMLDialogElement>(null),id=useId();
  useEffect(()=>{
    const dialog=ref.current;
    if(!dialog||!open)return;
    const root=dialog.getRootNode();
    let prior=(root instanceof ShadowRoot?root.activeElement:null)??document.activeElement;
    while(prior?.shadowRoot?.activeElement)prior=prior.shadowRoot.activeElement;
    if(!dialog.open)dialog.showModal();
    return ()=>{if(dialog.open)dialog.close();const target=returnFocus?.isConnected?returnFocus:prior;if(target instanceof HTMLElement&&target.isConnected)target.focus({preventScroll:true});};
  },[open]);
  return <dialog className="ui-dialog" data-variant={variant} ref={ref} aria-labelledby={id} aria-describedby={description?id+"-description":undefined}
    onCancel={event=>{event.preventDefault();if(!busy)onClose();}}>
    <div className="ui-dialog-header"><h2 id={id}>{title}</h2><Button aria-label={closeLabel} disabled={busy} onClick={onClose}><X aria-hidden="true"/></Button></div>
    <div className="ui-dialog-body">{description&&<p className="ui-muted" id={id+"-description"}>{description}</p>}{children}</div>
  </dialog>;
}
export function Menu({label,children}:{label:string;children:ReactNode}){
  return <details className="ui-menu"><summary className="ui-menu-trigger">{label}</summary><div className="ui-menu-content">{children}</div></details>;
}
