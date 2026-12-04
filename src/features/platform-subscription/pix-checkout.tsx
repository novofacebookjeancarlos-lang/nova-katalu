import { useActionNotification } from "../../ui/vitrina/action-feedback";
import { motion,useReducedMotion } from "motion/react";
import { RippleButton } from "../../ui/vitrina/motion/ripple-button";
import { BadgeCheck, Check, Clipboard, Clock3, LockKeyhole, QrCode, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { formatBillingDate, formatBillingMoney } from "./plan-account";
import { pixExpiresAt, type PixPayment } from "./pix-payment";

export function PixCheckout({ payment, planName, busy, onRefresh, onClose }: {
  payment: PixPayment;
  planName?: string;
  busy: boolean;
  onRefresh: () => void;
  onClose: () => void;
}) {
  const reduce=useReducedMotion();
  const toast=useActionNotification();
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "manual">("idle");
  const [now, setNow] = useState(Date.now);
  const title = useRef<HTMLHeadingElement>(null);
  const code = useRef<HTMLInputElement>(null);
  const expired = now >= pixExpiresAt(payment.expirationDate);

  useEffect(() => {
    title.current?.focus();
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(payment.payload);
      setCopyStatus("copied");toast("success","Código Pix copiado.");
    } catch {
      code.current?.focus();
      code.current?.select();
      setCopyStatus("manual");toast("info","Código selecionado. Copie pelo menu do seu dispositivo.");
    }
  }

  return <motion.section initial={reduce?false:{opacity:0,y:16,scale:.985}} animate={{opacity:1,y:0,scale:1}} className="pix-checkout" aria-labelledby="pix-checkout-title">
    <header className="pix-checkout-header">
      <span className="my-plan-mini-icon"><QrCode size={21} aria-hidden="true" /></span>
      <div>
        <h2 id="pix-checkout-title" tabIndex={-1} ref={title}>Pague com Pix</h2>
        <p>Mensalidade {planName ? `do plano ${planName}` : "da sua assinatura"}</p>
      </div>
      <button type="button" className="pix-close" aria-label="Fechar pagamento Pix" onClick={onClose}>
        <X size={20} aria-hidden="true" />
      </button>
    </header>
    <div className="pix-checkout-body">
      <div className="pix-qr">
        {!expired ? <img width="184" height="184" src={`data:image/png;base64,${payment.encodedImage}`}
          alt="QR Code Pix desta mensalidade" /> : <Clock3 size={36} aria-hidden="true" />}
      </div>
      <div className="pix-checkout-details">
        <div className="pix-total">
          <div><span>Total a pagar</span><strong>{formatBillingMoney(payment.amountCents)}</strong></div>
          <div><span>Vencimento da mensalidade</span><strong>{formatBillingDate(payment.dueOn)}</strong></div>
        </div>
        {expired ? <>
          <p>Seu código Pix expirou. Consulte a mensalidade para atualizar o código.</p>
          <button type="button" className="my-plan-primary" disabled={busy} onClick={onRefresh}>
            Atualizar código Pix
          </button>
        </> : <>
          <p>Abra o app do seu banco e escaneie o QR Code ou use o Pix Copia e Cola.</p>
          <label htmlFor="subscription-pix-code">Pix Copia e Cola</label>
          <div className="pix-copy">
            <input ref={code} id="subscription-pix-code" readOnly value={payment.payload} />
            <RippleButton type="button" className="my-plan-primary" onClick={() => void copy()}>
              {copyStatus === "copied" ? <Check size={17} aria-hidden="true" /> : <Clipboard size={17} aria-hidden="true" />}
              {copyStatus === "copied" ? "Código copiado" : "Copiar código Pix"}
            </RippleButton>
          </div>
          {copyStatus === "manual" && <p role="status">Código selecionado. Copie pelo menu do seu dispositivo.</p>}
        </>}
      </div>
    </div>
    <footer className="pix-checkout-footer">
      <span><LockKeyhole size={16} aria-hidden="true" /> Pagamento processado pelo Asaas</span>
      <span><BadgeCheck size={17} aria-hidden="true" /> {expired ? "Código expirado" : "Aguardando confirmação automática"}</span>
    </footer>
  </motion.section>;
}
