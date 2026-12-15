import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { useLayoutEffect, useRef, type ReactNode } from "react";
import "./workspace-drawer.css";

export function WorkspaceDrawer({ title, description, busy, onClose, children, returnFocus }: {
  title: string; description: string; busy: boolean; onClose: () => void; children: ReactNode; returnFocus?: HTMLElement|null;
}) {
  const previous = useRef<HTMLElement | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    previous.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  }, []);
  return <Dialog.Root open onOpenChange={open => { if (!open && !busy) onClose(); }}>
    <Dialog.Portal>
      <Dialog.Overlay className="catalog-drawer-backdrop" data-workspace-overlay="" />
      <Dialog.Content className="catalog-drawer" data-workspace-drawer="" data-admin-appearance="tailadmin"
        onOpenAutoFocus={event => { event.preventDefault(); heading.current?.focus(); }}
        onCloseAutoFocus={event => { event.preventDefault(); const target=returnFocus?.isConnected?returnFocus:previous.current; if(target?.isConnected)target.focus({preventScroll:true}); }}
        onEscapeKeyDown={event => { if (busy) event.preventDefault(); }}
        onPointerDownOutside={event => { if (busy) event.preventDefault(); }}>
        <header>
          <div><Dialog.Title ref={heading} tabIndex={-1}>{title}</Dialog.Title>
            <Dialog.Description>{description}</Dialog.Description></div>
          <Dialog.Close aria-label="Fechar" disabled={busy}><X size={18} aria-hidden="true" /></Dialog.Close>
        </header>
        <div className="catalog-drawer-body">{children}</div>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
