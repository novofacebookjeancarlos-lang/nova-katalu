import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { CircleCheck, CircleAlert, Info, X } from "lucide-react";
import "./action-feedback.css";

import {FeedbackContext,useActionNotification,useNoticeQueue,type Kind,type Notice} from "../../lib/action-feedback-state";
export {useActionNotification,postalCodeError} from "../../lib/action-feedback-state";
export function ActionFeedbackProvider({ children, merchant=false }: { children: ReactNode; merchant?:boolean }) {
  const {notices,notify,dismiss}=useNoticeQueue();
  useEffect(() => {
    let queued = false;
    function invalid(event: Event) {
      const field = event.target;
      if (!(field instanceof HTMLInputElement || field instanceof HTMLSelectElement || field instanceof HTMLTextAreaElement) || queued) return;
      if(field.closest("[data-layout-boundary], [data-layout-bag], [data-zoom-owner]"))return;
      queued = true;
      queueMicrotask(() => { queued = false; });
      notify("error", "Confira os campos destacados e corrija os dados antes de continuar.");
    }
    document.addEventListener("invalid", invalid, true);
    return () => document.removeEventListener("invalid", invalid, true);
  }, [notify]);
  return <FeedbackContext.Provider value={notify}>
    {children}
    {merchant?<MerchantNoticeStack notices={notices} dismiss={dismiss}/>:<div className="kt-notice-stack" role="region" aria-label="Notificações">
      {notices.map(({ id, kind, message }) => {
        const Icon = kind === "success" ? CircleCheck : kind === "error" ? CircleAlert : Info;
        return <div key={id} className="kt-notice" data-vt-notice="" data-kind={kind}>
          <Icon size={21} aria-hidden="true" />
          <div role={kind === "error" ? "alert" : "status"}><strong>{kind === "success" ? "Tudo certo!" : kind === "error" ? "Atenção" : "Informação"}</strong><p>{message}</p></div>
          <button type="button" aria-label="Fechar notificação" onClick={() => dismiss(id)}><X size={18} aria-hidden="true" /></button>
        </div>;
      })}
    </div>}
  </FeedbackContext.Provider>;
}

function MerchantNoticeStack({notices,dismiss}:{notices:Notice[];dismiss:(id:number)=>void}){
 return <div className="ui-root pt-feedback-stack" role="region" aria-label="Notificações">
  {notices.map(({id,kind,message})=>{const Icon=kind==="success"?CircleCheck:kind==="error"?CircleAlert:Info;return <div className="pt-feedback-notice" key={id} data-kind={kind}>
   <Icon className="pt-feedback-icon" aria-hidden="true"/>
   <div className="pt-feedback-copy" role={kind==="error"?"alert":"status"}><strong className="pt-feedback-title">{kind==="success"?"Tudo certo!":kind==="error"?"Atenção":"Informação"}</strong><p className="pt-feedback-message">{message}</p></div>
   <button className="pt-feedback-dismiss" type="button" aria-label="Fechar notificação" onClick={()=>dismiss(id)}><X className="pt-feedback-icon" aria-hidden="true"/></button>
  </div>;})}
 </div>;
}

export function ActionFeedback({ message, kind, className }: { message: string; kind: Kind; className?: string }) {
  const notify = useActionNotification();
  useEffect(() => { if (message) notify(kind, message); }, [message, kind, notify]);
  return message ? <p className={className} data-error={kind === "error"} role={kind==="error"?"alert":"status"}>{message}</p> : null;
}

