import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";

type Invite = { id: string; email: string; issued_at: string; redeem_before: string; redeemed_at: string | null };
type Grant = { store_id: string; valid_until: string; revoked_at: string | null };
const format = (value: string) => new Date(value).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });

export function BetaInvites({ db }: { db: SupabaseClient }) {
  const [invites, setInvites] = useState<Invite[]>([]);
  const [grants, setGrants] = useState<Grant[]>([]);
  const [email, setEmail] = useState("");
  const [createdCode, setCreatedCode] = useState("");
  const [createdEmail, setCreatedEmail] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState(false);
  const load = useCallback(async () => {
    const [issued, access] = await Promise.all([
      db.from("beta_invites").select("id,email,issued_at,redeem_before,redeemed_at").order("issued_at"),
      db.from("beta_access_grants").select("store_id,valid_until,revoked_at").order("valid_until"),
    ]);
    if (issued.error || access.error) throw issued.error ?? access.error;
    setInvites(issued.data ?? []);
    setGrants(access.data ?? []);
  }, [db]);
  useEffect(() => { void load().catch(() => { setError(true); setNotice("Não foi possível consultar os convites."); }); }, [load]);

  async function issue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || invites.length >= 5) return;
    setBusy(true); setNotice(""); setError(false); setCreatedCode("");
    try {
      const invitation_code = crypto.randomUUID();
      const invited_email = email.trim().toLowerCase();
      const { error: issueError } = await db.rpc("issue_beta_invite", { invited_email, invitation_code });
      if (issueError) throw issueError;
      setCreatedCode(invitation_code);
      setCreatedEmail(invited_email);
      setEmail("");
      setNotice("Convite criado. Copie o código agora: ele não será exibido novamente.");
      await load();
    } catch (cause) {
      setError(true);
      setNotice(cause instanceof Error ? cause.message : "Não foi possível emitir convite.");
    } finally { setBusy(false); }
  }

  async function revoke(store_id: string) {
    if (!reason.trim() || busy) return;
    setBusy(true); setNotice(""); setError(false);
    try {
      const { error: rpcError } = await db.rpc("revoke_beta_access", { shop: store_id, reason: reason.trim() });
      if (rpcError) throw rpcError;
      setReason("");
      await load();
      setNotice("Teste revogado e registrado no histórico administrativo.");
    } catch (cause) {
      setError(true);
      setNotice(cause instanceof Error ? cause.message : "Não foi possível revogar o teste.");
    } finally { setBusy(false); }
  }

  return <section className="card">
    <h2>Beta fechado · cinco vagas</h2>
    <p>Convites exclusivos para o catálogo WhatsApp, válidos por sete dias após a ativação.
      Não geram pagamentos nem são contabilizados como assinaturas pagas.</p>
    <p role="status" aria-live="polite">{invites.length}/5 convites emitidos</p>
    <form onSubmit={event => void issue(event)} className="row">
      <label htmlFor="beta-email">E-mail do participante</label>
      <input id="beta-email" type="email" required maxLength={254} value={email}
        onChange={event => setEmail(event.target.value)} disabled={busy || invites.length >= 5}
        placeholder="pessoa@exemplo.com" />
      <button type="submit" disabled={busy || invites.length >= 5}>{busy ? "Criando…" : "Gerar convite"}</button>
    </form>
    {createdCode && <div role="status" className="card">
      <strong>Código de uso único para {createdEmail}</strong>
      <p><code>{createdCode}</code></p>
      <p>O participante deve criar sua loja, finalizar a pré-configuração e inserir o código em Meu plano.</p>
      <button type="button" onClick={() => void navigator.clipboard.writeText(createdCode)}>Copiar código</button>
    </div>}
    {notice && <p role={error ? "alert" : "status"}>{notice}</p>}
    <h3>Convites emitidos</h3>
    {invites.length === 0 ? <p>Nenhum convite emitido.</p> :
      <ul>{invites.map(item => <li key={item.id}>
        <strong>{item.email}</strong> · {item.redeemed_at ? "Resgatado" : new Date(item.redeem_before) > new Date() ? "Aguardando ativação" : "Expirado"}
      </li>)}</ul>}
    <h3>Testes ativados</h3>
    {grants.length === 0 ? <p>Nenhuma loja ativada por convite.</p> : <>
      <label htmlFor="beta-revoke-reason">Motivo para revogação (mínimo 5 caracteres)</label>
      <input id="beta-revoke-reason" maxLength={250} value={reason}
        onChange={event => setReason(event.target.value)} placeholder="Motivo de revogação" />
      <ul>{grants.map(grant => <li key={grant.store_id}>
        <span>Loja {grant.store_id.slice(0, 8)} · até {format(grant.valid_until)} · {grant.revoked_at ? "Revogado" : "Concedido"}</span>
        {!grant.revoked_at && <button type="button" disabled={busy || reason.trim().length < 5}
          onClick={() => void revoke(grant.store_id)}>Revogar acesso</button>}
      </li>)}</ul>
    </>}
  </section>;
}
