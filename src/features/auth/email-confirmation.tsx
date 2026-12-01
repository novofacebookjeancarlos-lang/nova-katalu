import { MailCheck } from "lucide-react";
import { useEffect, useRef } from "react";

export function EmailConfirmation({ email, onClose }: { email: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);

  return <dialog ref={dialog} className="remote-email-dialog" aria-labelledby="remote-email-title"
    aria-describedby="remote-email-description" onClose={onClose}>
    <span className="remote-email-illustration" aria-hidden="true"><MailCheck size={42} /></span>
    <h2 id="remote-email-title">Confira seu e-mail</h2>
    <p id="remote-email-description">Enviamos um link de verificação para <strong>{email}</strong>. Confirme seu endereço para acessar sua loja.</p>
    <form method="dialog"><button type="submit" autoFocus>Entendi</button></form>
  </dialog>;
}
