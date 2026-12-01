import { RemoteSettingsShell } from "../components/remote-settings-shell";
import { createFileRoute } from "@tanstack/react-router";
import { useState,type FormEvent } from "react";
import { useSession } from "../lib/session";
export const Route = createFileRoute("/conta")({component:Account,ssr:false});

function Account() {
  const {db,session} = useSession();
  const [message,setMessage] = useState("");
  const [busy,setBusy] = useState(false);
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!db || !session) return;
    setBusy(true);
    try {
      const email = String(new FormData(event.currentTarget).get("email")).trim();
      const {error} = await db.auth.updateUser({email},{emailRedirectTo:`${window.location.origin}/conta`});
      if (error) throw error;
      setMessage("Confira a confirmação da alteração no e-mail.");
    } catch(error) {setMessage(error instanceof Error?error.message:"Não foi possível atualizar.");}
    finally {setBusy(false);}
  }
  return <RemoteSettingsShell title="Minha conta" subtitle="Gerencie os dados e a segurança do seu acesso.">
    {session ? <form className="card" onSubmit={submit}><p>E-mail atual: {session.user.email}</p>
      <label>Novo e-mail<input required type="email" name="email" autoComplete="email"/></label>
      <button disabled={busy}>Solicitar alteração</button><p role="status">{message}</p>
    </form> : <p><a href="/acesso">Entre para acessar sua conta</a></p>}
    <a href="/acesso?modo=recuperar">Redefinir senha por e-mail</a>
  </RemoteSettingsShell>;
}
