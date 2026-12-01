import { useState, type FormEvent } from "react";
import { Dialog } from "../../ui/vitrina/dialog";
import type { Store } from "./repository";
import { Registry } from "./views";

function statusOf(store: Store) {
  return store.suspended_at ? "suspended" : store.subscription ?? "pending";
}

function labelOf(store: Store) {
  const labels: Record<string, string> = { suspended: "Suspensa pelo Control", active: "Ativa", pending: "Pendente" };
  const status = statusOf(store);
  return labels[status] ?? status;
}

export function StoreRegistry({ stores, changeStatus }: {
  stores: Store[];
  changeStatus: (store: Store, reason: string) => Promise<void>;
}) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("");
  const [target, setTarget] = useState<Store>();
  const [details, setDetails] = useState<Store>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const needle = search.trim().toLocaleLowerCase("pt-BR");
  const matching = stores.filter(store => (!filter || statusOf(store) === filter) &&
    [store.slug, store.email].some(text => text?.toLocaleLowerCase("pt-BR").includes(needle)));

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!target || busy) return;
    const reason = String(new FormData(event.currentTarget).get("reason")).trim();
    if (reason.length < 5) { setError("Informe um motivo com pelo menos cinco caracteres."); return; }
    setBusy(true);
    setError("");
    try {
      await changeStatus(target, reason);
      setTarget(undefined);
    } catch {
      setError("Não foi possível atualizar a loja. Tente novamente.");
    } finally { setBusy(false); }
  }

  const planLabels: Record<string,string> = { active: "Ativa", pending: "Pendente", canceled: "Cancelada", past_due: "Atrasada", expired: "Expirada" };
  const due = (value: string | null) => value ? new Date(value).toLocaleDateString("pt-BR", { timeZone: "UTC" }) : "Não informado";

  return <section aria-label="Lojas cadastradas">
    <div className="control-filters">
      <label>Buscar por loja ou e-mail<input type="search" value={search} onChange={event => setSearch(event.target.value)} /></label>
      <label>Situação<select value={filter} onChange={event => setFilter(event.target.value)}>
        <option value="">Todas</option><option value="active">Ativas</option><option value="suspended">Suspensas</option><option value="pending">Pendentes</option>
      </select></label>
    </div>
    <Registry columns={["Loja", "Proprietário", "Situação", "Assinatura", "Vencimento", "Ações"]} empty={stores.length ? "Nenhuma loja corresponde aos filtros." : "Nenhuma loja cadastrada."}
      rows={matching.map(store => ({
        id: store.id, cells: [store.slug, store.email, <span className="control-badge" data-status={statusOf(store)}>{labelOf(store)}</span>,
          planLabels[store.subscription ?? "pending"] ?? (store.subscription || "Pendente"), due(store.paid_until),
          <div className="control-row-actions">
            <button type="button" className="control-secondary" aria-label={`Ver detalhes de ${store.slug}`}
              onClick={() => setDetails(store)}>Detalhes</button>
            <button type="button" className="control-secondary" aria-label={`${store.suspended_at ? "Reativar" : "Suspender"} ${store.slug}`}
              onClick={() => { setError(""); setTarget(store); }}>{store.suspended_at ? "Reativar" : "Suspender"}</button>
          </div>],
      }))} />
    {details && <Dialog title={`Detalhes de ${details.slug}`} onClose={() => setDetails(undefined)}>
      <dl className="control-detail-list">
        <div><dt>Identificação da loja</dt><dd>{details.slug}</dd></div>
        <div><dt>Proprietário</dt><dd>{details.email}</dd></div>
        <div><dt>Estado atual</dt><dd>{labelOf(details)}</dd></div>
        <div><dt>Assinatura</dt><dd>{planLabels[details.subscription ?? "pending"] ?? details.subscription ?? "Pendente"}</dd></div>
        <div><dt>Vencimento registrado</dt><dd>{due(details.paid_until)}</dd></div>
      </dl>
      <footer><button type="button" className="control-secondary" onClick={() => setDetails(undefined)}>Fechar</button></footer>
    </Dialog>}
    {target && <Dialog title={target.suspended_at ? "Reativar loja" : "Suspender loja"} busy={busy} onClose={() => setTarget(undefined)}>
      <form onSubmit={submit}>
        <p>Loja <strong>{target.slug}</strong>. O motivo será registrado no histórico administrativo.</p>
        <label>Motivo<textarea name="reason" required minLength={5} maxLength={300} rows={3} /></label>
        {error && <p role="alert">{error}</p>}
        <footer><button type="button" className="control-secondary" disabled={busy} onClick={() => setTarget(undefined)}>Cancelar</button>
          <button type="submit" className={target.suspended_at ? undefined : "control-danger"} disabled={busy}>
            {busy ? "Salvando…" : target.suspended_at ? "Confirmar reativação" : "Confirmar suspensão"}</button></footer>
      </form>
    </Dialog>}
  </section>;
}
