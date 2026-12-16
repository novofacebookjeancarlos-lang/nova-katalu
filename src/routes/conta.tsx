import {useActionLock} from "../ui/vitrina/primitives";
import { AdminRoutePending } from "../components/merchant/navigation";
import { userErrorMessage } from "../lib/user-errors";
import { createFileRoute } from "@tanstack/react-router";
import { AtSign, ArrowRight, CircleCheck, KeyRound, Mail, ShieldCheck, UserRound } from "lucide-react";
import { UiIsland, Card, Stack, Input, Field, Button, Skeleton, InlineNotice } from "../ui";


import { useState, type FormEvent } from "react";
import { RemoteSettingsShell } from "../components/remote-settings-shell";
import { useSession } from "../lib/session";
import { brand } from "../lib/brand";


export const Route = createFileRoute("/conta")({ component: Account, pendingComponent:AdminRoutePending, pendingMs:0, pendingMinMs:0, ssr:false });

function Account() {

  const { db, session } = useSession();
  const [message, setMessage] = useState("");
  const [isError, setIsError] = useState(false);
  const [busy, setBusy] = useState(false);
  const lock=useActionLock();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!db || !session || busy) return;
    const form = event.currentTarget;
    const email = String(new FormData(form).get("email") ?? "").trim();
    if (email.toLowerCase() === session.user.email?.toLowerCase()) {
      setIsError(true);
      setMessage("Informe um endereço diferente do e-mail atual.");
      return;
    }
    if(!lock.acquire())return;
    setBusy(true);
    setMessage("");
    setIsError(false);
    try {
      const { error } = await db.auth.updateUser({ email }, {
        emailRedirectTo: `${window.location.origin}/conta`,
      });
      if (error) throw error;
      setMessage("Enviamos instruções para confirmar a alteração. Confira seus e-mails.");
      form.reset();
    } catch (error) {
      setIsError(true);
      setMessage(userErrorMessage(error, "Não foi possível alterar seu e-mail. Confira o endereço e tente novamente."));
    } finally {
      lock.release();setBusy(false);
    }
  }

  return <RemoteSettingsShell title="Minha conta" subtitle="Seus dados, acesso e segurança em um só lugar.">
    <UiIsland><Stack>
    {db && session === undefined ? <Card><Skeleton label="Carregando informações da conta"/></Card> : !session || !db ?
      <Card title="Acesse suas configurações" description="Entre na sua conta para gerenciar os dados e a segurança."><a className="ui-button" data-variant="primary" href="/acesso">Entrar na minha conta <ArrowRight size={17} aria-hidden="true"/></a></Card> :
      <>
        <Card title="Informações da conta" description={`Seus dados de identificação na ${brand.name}.`}>
          <dl className="pt-form-grid"><div><dt className="ui-muted">E-mail de acesso</dt><dd>{session.user.email ?? "Não informado"}</dd></div><div><dt className="ui-muted">Identificação da conta</dt><dd className="pt-entity-copy">{session.user.id}</dd></div></dl>
        </Card>
        <Card title="Alterar endereço de e-mail" description="Enviaremos uma confirmação antes de atualizar o acesso.">
          <form onSubmit={submit} className="pt-stack" aria-busy={busy}>
            <Field label="Novo endereço de e-mail"><Input id="account-email" name="email" required type="email" autoComplete="email" placeholder="seuemail@exemplo.com" disabled={busy}/></Field>
            <div className="pt-workspace-actions"><Button type="submit" variant="primary" busy={busy}>{busy?"Enviando confirmação…":"Solicitar alteração"} <ArrowRight size={17} aria-hidden="true"/></Button></div>
            {message&&<InlineNotice tone={isError?"danger":"success"}>{message}</InlineNotice>}
          </form>
        </Card>
        <Card title="Senha e segurança" description="Você pode redefinir sua senha usando um link enviado ao seu e-mail.">
          <a className="ui-button" href="/acesso?modo=recuperar">Redefinir senha por e-mail <ArrowRight size={17} aria-hidden="true"/></a>
        </Card>
      </>}
    <Card title="Privacidade" description="Consulte seus direitos ou envie um pedido sobre os dados da conta."><a className="ui-button" href="/privacidade/solicitacoes">Solicitações de privacidade</a></Card>
    </Stack></UiIsland>
  </RemoteSettingsShell>;
}
