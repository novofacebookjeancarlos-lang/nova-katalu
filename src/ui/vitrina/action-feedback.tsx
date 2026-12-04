import { createPortal } from "react-dom";
import { attachFieldFeedback } from "./field-feedback";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { CircleCheck, CircleAlert, Info, X } from "lucide-react";
import "./action-feedback.css";

type Kind = "success" | "error" | "info";
type Notice = { id: number; kind: Kind; message: string };
type Notify = (kind: Kind, message: string) => void;
const FeedbackContext = createContext<Notify>(() => {});
export const useActionNotification = () => useContext(FeedbackContext);

export function ActionFeedbackProvider({ children }: { children: ReactNode }) {
  const [notices, setNotices] = useState<Notice[]>([]);
  const next = useRef(0);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  const dismiss = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (timer !== undefined) clearTimeout(timer);
    timers.current.delete(id);
    setNotices(previous => previous.filter(item => item.id !== id));
  }, []);
  const notify = useCallback<Notify>((kind, message) => {
    if (!message.trim()) return;
    const id = ++next.current;
    setNotices(previous => [...previous.filter(item => item.message !== message || item.kind !== kind).slice(-2), { id, kind, message }]);
    if (kind !== "error") timers.current.set(id, setTimeout(() => dismiss(id), 6500));
  }, [dismiss]);
  useEffect(() => {
    const activeTimers = timers.current;
    return () => { activeTimers.forEach(clearTimeout); activeTimers.clear(); };
  }, []);
  useEffect(() => attachFieldFeedback(notify), [notify]);
  const [dialog, setDialog] = useState<HTMLElement|null>(null);
  useEffect(() => {
    const update=()=>{const open=document.querySelectorAll<HTMLElement>('dialog[open], [role="dialog"][data-state="open"]');setDialog(open.item(open.length-1)||null);};
    update();
    const observer=new MutationObserver(update);observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:["open","data-state"]});
    return ()=>observer.disconnect();
  },[]);
  const viewport = <div className="kt-notice-stack" role="region" aria-label="Notificações">
      {notices.map(({ id, kind, message }) => {
        const Icon = kind === "success" ? CircleCheck : kind === "error" ? CircleAlert : Info;
        return <div key={id} className="kt-notice" data-kind={kind}>
          <Icon size={21} aria-hidden="true" />
          <div role={kind === "error" ? "alert" : "status"}><strong>{kind === "success" ? "Tudo certo!" : kind === "error" ? "Atenção" : "Informação"}</strong><p>{message}</p></div>
          <button type="button" aria-label="Fechar notificação" onClick={() => dismiss(id)}><X size={18} aria-hidden="true" /></button>
        </div>;
      })}
    </div>;
  return <FeedbackContext.Provider value={notify}>
    {children}
    {dialog&&dialog.isConnected?createPortal(viewport,dialog):viewport}
  </FeedbackContext.Provider>;
}

export function ActionFeedback({ message, kind, className }: { message: string; kind: Kind; className?: string }) {
  const notify = useActionNotification();
  useEffect(() => { if (message) notify(kind, message); }, [message, kind, notify]);
  return message ? <p className={className} data-error={kind === "error"} role={kind==="error"?"alert":"status"}>{message}</p> : null;
}

export function postalCodeError(value: string, required = true): string {
  const digits = value.replace(/\D/g, "");
  if (!digits && !required) return "";
  if (!digits) return "Informe o CEP com 8 números.";
  if (digits.length === 8) return "";
  if (digits.length > 8) return "O CEP deve ter exatamente 8 números. Confira os dígitos.";
  const missing = 8 - digits.length;
  return missing === 1 ? "Falta 1 número para completar o CEP. Confira e informe os 8 números." : `Faltam ${missing} números para completar o CEP. Confira e informe os 8 números.`;
}
