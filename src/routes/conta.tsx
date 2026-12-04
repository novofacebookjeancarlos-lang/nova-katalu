import { useActionNotification } from "../ui/vitrina/action-feedback";
import { userErrorMessage } from "../lib/user-errors";
import { createFileRoute } from "@tanstack/react-router";
import { AtSign, ArrowRight, CircleCheck, KeyRound, Mail, ShieldCheck, UserRound } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { LoadingState } from "../ui/vitrina/dashboard";
import { RippleButton } from "../ui/vitrina/motion/ripple-button";
import { useState, type FormEvent } from "react";
import { RemoteSettingsShell } from "../components/remote-settings-shell";
import { useSession } from "../lib/session";
import { brand } from "../lib/brand";
import "../styles/settings-forms.css";

export const Route = createFileRoute("/conta")({ component: Account, ssr: false });

function Account() {
  const reduce=useReducedMotion();
  const toast=useActionNotification();
  const { db, session } = useSession();
  const [message, setMessage] = useState("");
  const [isError, setIsError] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!db || !session || busy) return;
    const form = event.currentTarget;
    const email = String(new FormData(form).get("email") ?? "").trim();
    if (email.toLowerCase() === session.user.email?.toLowerCase()) {
      setIsError(true);
      setMessage("Informe um endereço diferente do e-mail atual.");toast("error","Informe um endereço diferente do e-mail atual.");
      return;
    }
    setBusy(true);
    setMessage("");
    setIsError(false);
    try {
      const { error } = await db.auth.updateUser({ email }, {
        emailRedirectTo: `${window.location.origin}/conta`,
      });
      if (error) throw error;
      setMessage("Enviamos instruções para confirmar a alteração. Confira seus e-mails.");toast("success","Enviamos instruções para confirmar a alteração. Confira seus e-mails.");
      form.reset();
    } catch (error) {
      setIsError(true);
      const msg=userErrorMessage(error, "Não foi possível alterar seu e-mail. Confira o endereço e tente novamente.");setMessage(msg);toast("error",msg);
    } finally {
      setBusy(false);
    }
  }

  return <RemoteSettingsShell title="Minha conta" subtitle="Seus dados, acesso e segurança em um só lugar.">
    {db && session === undefined ? <LoadingState label="Carregando informações da conta"/> : !session || !db ?
      <section className="settings-panel"><h2>Acesse suas configurações</h2>
        <p>Entre na sua conta para gerenciar os dados e a segurança.</p>
        <a className="settings-primary" href="/acesso">Entrar na minha conta <ArrowRight size={17} aria-hidden="true" /></a>
      </section> :
      <>
        <motion.section className="settings-panel account-profile" aria-labelledby="settings-profile-title" initial={reduce?false:{opacity:0,y:10}} animate={{opacity:1,y:0}}> 
          <div className="settings-panel-head">
            <span className="settings-panel-icon"><UserRound size={20} aria-hidden="true" /></span>
            <div><h2 id="settings-profile-title">Informações da conta</h2><p>Seus dados de identificação na {brand.name}.</p></div>
          </div>
          <dl className="settings-details">
            <div><dt><Mail size={16} aria-hidden="true" /> E-mail de acesso</dt><dd>{session.user.email ?? "Não informado"}</dd></div>
            <div><dt><ShieldCheck size={16} aria-hidden="true" /> Identificação da conta</dt><dd className="settings-id">{session.user.id}</dd></div>
          </dl>
        </motion.section>
        <section className="settings-panel" aria-labelledby="settings-email-title">
          <div className="settings-panel-head">
            <span className="settings-panel-icon"><AtSign size={20} aria-hidden="true" /></span>
            <div><h2 id="settings-email-title">Alterar endereço de e-mail</h2>
              <p>Enviaremos uma confirmação antes de atualizar o acesso.</p></div>
          </div>
          <form onSubmit={submit} className="settings-form" aria-busy={busy}>
            <label htmlFor="account-email">Novo endereço de e-mail
              <input id="account-email" name="email" required type="email" autoComplete="email"
                placeholder="seuemail@exemplo.com" disabled={busy} />
            </label>
            <RippleButton type="submit" className="settings-primary" disabled={busy}>
              {busy ? "Enviando confirmação…" : "Solicitar alteração"} <ArrowRight size={17} aria-hidden="true" />
            </RippleButton>
            {message && <motion.p initial={reduce?false:{opacity:0,y:5}} animate={{opacity:1,y:0}} className="settings-notice" data-error={isError} role={isError ? "alert" : "status"}>
              {!isError && <CircleCheck size={18} aria-hidden="true" />}{message}</motion.p>}
          </form>
        </section>
        <section className="settings-panel settings-security" aria-labelledby="settings-security-title">
          <div className="settings-panel-head">
            <span className="settings-panel-icon"><KeyRound size={20} aria-hidden="true" /></span>
            <div><h2 id="settings-security-title">Senha e segurança</h2>
              <p>Você pode redefinir sua senha usando um link enviado ao seu e-mail.</p></div>
          </div>
          <a className="settings-outline" href="/acesso?modo=recuperar">
            Redefinir senha por e-mail <ArrowRight size={17} aria-hidden="true" />
          </a>
        </section>
      </>}
    <section className="settings-panel">
      <h2>Privacidade</h2>
      <p>Consulte seus direitos ou envie um pedido sobre os dados da conta.</p>
      <a className="settings-outline" href="/privacidade/solicitacoes">Solicitações de privacidade</a>
    </section>
  </RemoteSettingsShell>;
}
