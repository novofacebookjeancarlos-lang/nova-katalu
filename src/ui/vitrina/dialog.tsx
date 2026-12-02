import { createContext, useContext, useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import "./management.css";

const DialogDismissContext = createContext({ dismiss: () => {}, disabled: true });

export function DialogDismiss({ children, className = "vt-secondary", label }: {
  children: ReactNode;
  className?: string;
  label?: string;
}) {
  const { dismiss, disabled } = useContext(DialogDismissContext);
  return <button type="button" className={className} aria-label={label} disabled={disabled} onClick={dismiss}>
    {children}
  </button>;
}

export function Dialog({ title, onClose, busy, children }: {
  title: string; onClose: () => void; busy?: boolean; children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const closeCallback = useRef(onClose);

  useEffect(() => { closeCallback.current = onClose; }, [onClose]);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => { if (dialog?.open) dialog.close(); };
  }, []);

  async function dismiss() {
    const dialog = ref.current;
    if (busy || !dialog?.open || dialog.hasAttribute("data-closing")) return;
    dialog.setAttribute("data-closing", "");
    await Promise.allSettled(dialog.getAnimations().map(animation => animation.finished));
    if (!dialog.isConnected || !dialog.open) return;
    dialog.close();
    closeCallback.current();
  }

  return <DialogDismissContext.Provider value={{ dismiss, disabled: !!busy }}>
    <dialog className="vt-dialog" ref={ref} aria-labelledby={titleId} aria-busy={busy || undefined}
      onCancel={event => { event.preventDefault(); void dismiss(); }}
      onClickCapture={event => { if (event.currentTarget.hasAttribute("data-closing")) event.stopPropagation(); }}
      onSubmitCapture={event => {
        if (event.currentTarget.hasAttribute("data-closing")) {
          event.preventDefault();
          event.stopPropagation();
        }
      }}>
      <header>
        <h2 id={titleId}>{title}</h2>
        <DialogDismiss label="Fechar"><X size={18} aria-hidden="true" /></DialogDismiss>
      </header>
      {children}
    </dialog>
  </DialogDismissContext.Provider>;
}
