import * as Dialog from "@radix-ui/react-dialog";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ReceiptText, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

function useCompactViewport() {
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(max-width: 640px)");
    const update = () => setCompact(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return compact;
}

export function OrderDrawer({ open, locked, title, subtitle, opener, onDismiss, onExited, children }: {
  open: boolean;
  locked: boolean;
  title: string;
  subtitle: string;
  opener: HTMLElement | null;
  onDismiss: () => void;
  onExited: () => void;
  children: ReactNode;
}) {
  const compact = useCompactViewport();
  const reduce = useReducedMotion();
  const heading = useRef<HTMLHeadingElement>(null);
  const rest = { x: 0, y: 0, opacity: 1 };
  const hidden = reduce ? { ...rest, opacity: 0 }
    : compact ? { ...rest, y: "100%" } : { ...rest, x: "100%" };

  return <Dialog.Root open>
    <Dialog.Portal forceMount>
      <AnimatePresence onExitComplete={onExited}>
        {open && <Dialog.Overlay key="backdrop" forceMount asChild>
          <motion.div className="order-overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }}
            exit={{ opacity: 0 }} transition={{ duration: reduce ? 0 : .24 }} />
        </Dialog.Overlay>}
        {open && <Dialog.Content key="panel" forceMount asChild
          onOpenAutoFocus={event => { event.preventDefault(); heading.current?.focus(); }}
          onCloseAutoFocus={event => {
            event.preventDefault();
            if (opener?.isConnected) opener.focus();
            else document.getElementById("order-search")?.focus();
          }}
          onEscapeKeyDown={event => { event.preventDefault(); if (!locked) onDismiss(); }}
          onPointerDownOutside={event => { event.preventDefault(); if (!locked) onDismiss(); }}>
          <motion.div className="order-drawer" initial={hidden} animate={rest} exit={hidden}
            transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 360, damping: 36, mass: .9 }}>
            <header className="order-drawer-header">
              <div className="order-drawer-icon"><ReceiptText aria-hidden="true" /></div>
              <div>
                <Dialog.Title ref={heading} tabIndex={-1}>{title}</Dialog.Title>
                <Dialog.Description>{subtitle}</Dialog.Description>
              </div>
              <button type="button" className="order-icon-button" aria-label="Fechar pedido" disabled={locked} onClick={onDismiss}><X aria-hidden="true" size={20} /></button>
            </header>
            {children}
          </motion.div>
        </Dialog.Content>}
      </AnimatePresence>
    </Dialog.Portal>
  </Dialog.Root>;
}
