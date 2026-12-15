import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import "./management.css";

export function Dialog({ title, onClose, busy, children }: {
  title: string; onClose: () => void; busy?: boolean; children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (dialog && !dialog.open) dialog.showModal();
    return () => { if (dialog?.open) dialog.close(); if(previous?.isConnected)previous.focus({preventScroll:true}); };
  }, []);
  return <dialog className="vt-dialog" data-vt-native-dialog="" ref={ref} aria-label={title}
    onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <header><h2>{title}</h2><button type="button" aria-label="Fechar" className="vt-secondary" disabled={busy} onClick={onClose}><X size={18} /></button></header>
    {children}
  </dialog>;
}
