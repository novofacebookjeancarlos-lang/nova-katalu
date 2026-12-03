import { useState, type FormEvent } from "react";
import { WorkspaceDrawer } from "../../ui/vitrina/workspace-drawer";
import { RippleButton } from "../../ui/vitrina/motion/ripple-button";
import { AnimatedBackground } from "../../ui/vitrina/motion/animated-background";
import { Search,ArrowUpRight,ShieldOff,ShieldCheck,Store as StoreIcon } from "lucide-react";
import {motion,useReducedMotion} from "motion/react";
import type { Store } from "./repository";
import { Registry } from "./views";
import { saoPauloDate } from "../platform-subscription/access-status";
import { detailHref } from "./insights";

function statusOf(store: Store) {
  return store.suspended_at ? "suspended" : store.subscription==="suspended" ? "billing_suspended" : store.subscription==="active" && (!store.paid_until || store.paid_until<saoPauloDate()) ? "expired" : store.subscription ?? "pending";
}

function labelOf(store: Store) {
  const labels: Record<string, string> = { suspended: "Suspensa pelo Control", billing_suspended:"Assinatura suspensa", active: "Ativa", pending: "Pendente", expired:"Vencida", late:"Vencida", canceled:"Cancelada", past_due:"Vencida" };
  const status = statusOf(store);
  return labels[status] ?? status;
}

export function StoreRegistry({ stores, changeStatus }: {
  stores: Store[];
  changeStatus: (store: Store, reason: string) => Promise<void>;
}) {
  const reduce=useReducedMotion();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("");
  const [target, setTarget] = useState<Store>();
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

  const planLabels: Record<string,string> = { active: "Ativa", pending: "Pendente", canceled: "Cancelada", past_due: "Atrasada", expired: "Expirada", suspended:"Suspensa", late:"Vencida" };
  const due = (value: string | null) => value ? new Date(value).toLocaleDateString("pt-BR", { timeZone: "UTC" }) : "Não informado";

  const filters=[["","Todas"],["active","Ativas"],["suspended","Suspensas"],["pending","Pendentes"],["expired","Vencidas"],["billing_suspended","Assinatura suspensa"]] as const;
  return <section className="ctrl-registry" aria-label="Lojas cadastradas">
    <div className="ctrl-registry-head"><div><h2>Gerenciar lojas</h2><p>Acompanhe os proprietários, assinaturas e acesso de cada loja.</p></div><span className="ctrl-count"><StoreIcon size={16}/>{stores.length} lojas cadastradas</span></div>
    <div className="ctrl-filter-panel">
      <div className="ctrl-status-filters vitrina-segments" role="group" aria-label="Filtrar situação da loja"><AnimatedBackground activeId={filter}>{filters.map(([id,label])=><button type="button" key={id} data-id={id} aria-pressed={filter===id} onClick={()=>setFilter(id)}><span>{label}</span><strong>{stores.filter(store=>!id||statusOf(store)===id).length}</strong></button>)}</AnimatedBackground></div>
      <div className="ctrl-search-row"><label className="ctrl-search"><Search size={17} aria-hidden="true"/><input type="search" aria-label="Buscar por loja ou e-mail" placeholder="Nome da loja ou e-mail" value={search} onChange={event=>setSearch(event.target.value)}/></label><span>{matching.length} resultado(s)</span>{(search||filter)&&<button type="button" className="control-secondary" onClick={()=>{setSearch("");setFilter("");}}>Limpar filtros</button>}</div>
    </div>
    <Registry key={filter+"|"+needle} columns={["Loja", "Proprietário", "Situação", "Assinatura", "Vencimento", "Ações"]} empty={stores.length ? "Nenhuma loja corresponde aos filtros." : "Nenhuma loja cadastrada."}
      rows={matching.map(store => ({
        id: store.id, sortValues:[store.slug,store.email,labelOf(store),planLabels[store.subscription??"pending"]??store.subscription??"",store.paid_until??"", ""], cells: [store.slug, store.email, <span className="control-badge" data-status={statusOf(store)}>{labelOf(store)}</span>,
          planLabels[store.subscription ?? "pending"] ?? (store.subscription || "Pendente"), due(store.paid_until),
          <div className="control-row-actions">
            <a className="control-secondary" href={detailHref(store.slug)} aria-label={`Ver detalhes de ${store.slug}`}>Detalhes <ArrowUpRight size={14} aria-hidden="true"/></a>
            <button type="button" className="control-secondary" aria-label={`${store.suspended_at ? "Reativar" : "Suspender"} ${store.slug}`}
              onClick={() => { setError(""); setTarget(store); }}>{store.suspended_at ? "Reativar" : "Suspender"}</button>
          </div>],
      }))} />
    {target&&<WorkspaceDrawer variant="control" title={target.suspended_at?"Reativar loja":"Suspender loja"} description="A alteração de acesso será registrada no histórico administrativo." busy={busy} onClose={()=>setTarget(undefined)}>
      <form onSubmit={submit}>
        <div className="ctrl-action-review" data-danger={!target.suspended_at}><span>{target.suspended_at?<ShieldCheck size={23}/>:<ShieldOff size={23}/>}</span><div><strong>{target.slug}</strong><p>{target.email}</p><small>{target.suspended_at?"O acesso será reavaliado conforme a assinatura da loja.":"O acesso da loja ficará suspenso pelo Control."}</small></div></div>
        <label>Motivo<textarea name="reason" required minLength={5} maxLength={300} rows={4} placeholder="Informe o motivo desta alteração"/></label>
        {error&&<motion.p initial={reduce?false:{y:6}} animate={{y:0}} role="alert" className="ctrl-error">{error}</motion.p>}
        <footer><button type="button" className="vt-secondary" disabled={busy} onClick={()=>setTarget(undefined)}>Cancelar</button><RippleButton type="submit" className={target.suspended_at?undefined:"vt-danger"} disabled={busy}>{busy?"Salvando…":target.suspended_at?"Confirmar reativação":"Confirmar suspensão"}</RippleButton></footer>
      </form>
    </WorkspaceDrawer>}
  </section>;
}
