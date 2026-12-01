import { MailCheck } from "lucide-react";
import { useEffect, useRef } from "react";

export function EmailConfirmation({ email, onClose }: { email: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);

  return <dialog ref={dialog} className="access-confirmation" aria-labelledby="access-confirmation-title"
    aria-describedby="access-confirmation-description" onClose={onClose}>
    <div className="access-confirmation-art" aria-hidden="true"><MailCheck size={46} strokeWidth={1.6} /></div>
    <div className="access-confirmation-body">
      <h2 id="access-confirmation-title">Confira seu e-mail</h2>
      <p id="access-confirmation-description">Enviamos um link para <strong>{email}</strong>. Confirme seu endereço para acessar o painel.</p>
    </div>
    <form method="dialog"><button className="access-submit" type="submit" autoFocus>Entendi</button></form>
  </dialog>;
}
