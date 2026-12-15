import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { CircleCheck, CircleAlert, Info, X } from "lucide-react";
import "./action-feedback.css";

import {FeedbackContext,useActionNotification,useNoticeQueue,type Kind} from "../../lib/action-feedback-state";
export {useActionNotification,postalCodeError} from "../../lib/action-feedback-state";
export function ActionFeedbackProvider({ children }: { children: ReactNode }) {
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
    <div className="kt-notice-stack" role="region" aria-label="Notificações">
      {notices.map(({ id, kind, message }) => {
        const Icon = kind === "success" ? CircleCheck : kind === "error" ? CircleAlert : Info;
        return <div key={id} className="kt-notice" data-feedback-notice="" data-kind={kind}>
          <Icon size={21} aria-hidden="true" />
          <div role={kind === "error" ? "alert" : "status"}><strong>{kind === "success" ? "Tudo certo!" : kind === "error" ? "Atenção" : "Informação"}</strong><p>{message}</p></div>
          <button type="button" aria-label="Fechar notificação" onClick={() => dismiss(id)}><X size={18} aria-hidden="true" /></button>
        </div>;
      })}
    </div>
  </FeedbackContext.Provider>;
}

export function ActionFeedback({ message, kind, className }: { message: string; kind: Kind; className?: string }) {
  const notify = useActionNotification();
  useEffect(() => { if (message) notify(kind, message); }, [message, kind, notify]);
  return message ? <p className={className} data-error={kind === "error"} role={kind==="error"?"alert":"status"}>{message}</p> : null;
}

