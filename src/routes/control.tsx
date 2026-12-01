import "../components/remote-ui.css";
import { BrandLink } from "../components/brand-link";
import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useSession } from "../lib/session";
import { money } from "../lib/brand";

export const Route = createFileRoute("/control")({ component: Control, ssr: false });
type Shop = { id: string; slug: string; email: string; suspended_at: string | null; subscription: string | null; paid_until: string | null };
type Charge = { provider_payment_id: string; store_id: string; amount_cents: number; status: string; due_on: string };
type Event = { id: string; store_id: string; actor_id: string; action: string; reason: string; occurred_at: string };

function Control() {
  const { db, session } = useSession();
  const [allowed, setAllowed] = useState<boolean>();
  const [shops, setShops] = useState<Shop[]>([]);
  const [charges, setCharges] = useState<Charge[]>([]);
  const [events, setEvents] = useState<Event[]>([]);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    if (!db || !session) return;
    const role = await db.rpc("is_platform_admin");
    setAllowed(!role.error && role.data === true);
    if (role.error || !role.data) return;
    const [s, c, e] = await Promise.all([
      db.rpc("control_stores"),
      db.from("billing_charges").select("provider_payment_id,store_id,amount_cents,status,due_on").order("due_on", { ascending: false }).limit(200),
      db.from("admin_events").select("id,store_id,actor_id,action,reason,occurred_at").order("occurred_at", { ascending: false }).limit(100),
    ]);
    setShops(s.data ?? []);
    setCharges(c.data ?? []);
    setEvents(e.data ?? []);
    const error = s.error ?? c.error ?? e.error;
    if (error) setMessage(error.message);
  }, [db, session]);
  useEffect(() => { void load(); }, [load]);

  async function toggleShop(event: FormEvent<HTMLFormElement>, shop: Shop) {
    event.preventDefault();
    if (!db) return;
    const reason = String(new FormData(event.currentTarget).get("reason") ?? "");
    setBusy(true);
    setMessage("");
    try {
      const { error } = await db.rpc("control_store_status", { shop: shop.id, suspended: !shop.suspended_at, reason });
      if (error) throw error;
      setMessage("Situação atualizada e registrada.");
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Não foi possível atualizar.");
    } finally { setBusy(false); }
  }

  const activeShops = shops.filter(shop => shop.subscription === "active" && !shop.suspended_at).length;
  const suspendedShops = shops.filter(shop => !!shop.suspended_at).length;
  const received = charges.filter(charge => charge.status === "paid").reduce((total, charge) => total + charge.amount_cents, 0);
  const filtered = shops.filter(shop => {
    const textMatch = `${shop.slug} ${shop.email}`.toLowerCase().includes(search.trim().toLowerCase());
    const status = shop.suspended_at ? "suspended" : shop.subscription === "active" ? "active" : "pending";
    return textMatch && (!filter || status === filter);
  });

  return <div className="vr-control">
    <div className="vr-control-layout">
      <aside className="vr-control-sidebar" aria-label="Navegação do Control">
        <BrandLink />
        <nav>
          <a href="#resumo">Visão geral</a>
          <a href="#lojas">Lojas e proprietários</a>
          <a href="#cobrancas">Cobranças</a>
          <a href="#historico">Histórico administrativo</a>
          <a href="/painel">Voltar ao painel</a>
        </nav>
      </aside>
      <main className="vr-page vr-control-main">
        <header className="vr-page-header">
          <div><span className="vr-kicker">Administração da plataforma</span><h1>Control</h1></div>
          <a href="/painel">Ir para o painel</a>
        </header>
        {!db ? <section className="card" role="alert">Banco indisponível.</section>
          : session === undefined || (session && allowed === undefined) ? <p role="status">Carregando dados…</p>
          : !session ? <section className="card"><a href="/acesso">Entre com uma conta autorizada</a></section>
          : !allowed ? <section className="card" role="alert">Acesso reservado a administradores.</section>
          : <>
            <section id="resumo" aria-label="Visão geral">
              <div className="vr-summary-grid">
                <article className="card"><p>Lojas cadastradas</p><strong>{shops.length}</strong></article>
                <article className="card"><p>Lojas ativas</p><strong>{activeShops}</strong></article>
                <article className="card"><p>Recebido nas cobranças exibidas</p><strong>{money(received)}</strong></article>
              </div>
              {suspendedShops > 0 && <p className="vr-control-note">{suspendedShops} {suspendedShops === 1 ? "loja suspensa" : "lojas suspensas"} no momento.</p>}
            </section>
            <section id="lojas" className="card vr-control-section">
              <div className="vr-section-heading"><div><h2>Lojas e proprietários</h2><p>Consulte o cadastro e gerencie o status das lojas.</p></div><span>{filtered.length} resultados</span></div>
              <div className="form-grid vr-control-filters">
                <label>Buscar loja ou e-mail<input value={search} onChange={event => setSearch(event.target.value)} placeholder="Nome, endereço ou e-mail" /></label>
                <label>Situação<select value={filter} onChange={event => setFilter(event.target.value)}>
                  <option value="">Todas</option><option value="active">Ativas</option>
                  <option value="suspended">Suspensas</option><option value="pending">Pendentes</option>
                </select></label>
              </div>
              <div className="vr-store-grid">
                {filtered.map(shop => <article className="vr-store-card" key={shop.id}>
                  <div><h3>{shop.slug}</h3><p>{shop.email}</p><span className="vr-status" data-state={shop.suspended_at ? "suspended" : shop.subscription === "active" ? "active" : "pending"}>{shop.suspended_at ? "Suspensa" : shop.subscription === "active" ? "Ativa" : shop.subscription ?? "Sem assinatura"}</span></div>
                  <form onSubmit={event => void toggleShop(event, shop)}>
                    <label>Motivo da alteração<input name="reason" minLength={5} maxLength={300} required placeholder="Informe o motivo" /></label>
                    <button disabled={busy}>{shop.suspended_at ? "Reativar loja" : "Suspender loja"}</button>
                  </form>
                </article>)}
                {!filtered.length && <p className="vr-control-empty">Nenhuma loja encontrada para os filtros escolhidos.</p>}
              </div>
            </section>
            <section id="cobrancas" className="card vr-control-section">
              <div className="vr-section-heading"><div><h2>Cobranças</h2><p>Últimas movimentações de assinatura.</p></div></div>
              {charges.length ? <div className="merchant-table-wrap"><table className="vr-control-table"><thead><tr><th>Vencimento</th><th>Loja</th><th>Situação</th><th>Valor</th></tr></thead><tbody>{charges.map(charge => <tr key={charge.provider_payment_id}>
                <td>{charge.due_on}</td><td>{shops.find(shop => shop.id === charge.store_id)?.slug ?? charge.store_id}</td><td>{charge.status}</td><td>{money(charge.amount_cents)}</td>
              </tr>)}</tbody></table></div> : <p className="vr-control-empty">Nenhuma cobrança registrada.</p>}
            </section>
            <section id="historico" className="card vr-control-section">
              <div className="vr-section-heading"><div><h2>Histórico administrativo</h2><p>Registro das ações realizadas no Control.</p></div></div>
              {events.length ? <ol className="vr-audit-list">{events.map(entry => <li key={entry.id}>
                <time dateTime={entry.occurred_at}>{new Date(entry.occurred_at).toLocaleString("pt-BR")}</time> · <strong>{entry.action}</strong> · {entry.reason} · operador {entry.actor_id}
              </li>)}</ol> : <p className="vr-control-empty">Nenhuma alteração registrada.</p>}
            </section>
          </>}
        {message && <p className="vr-control-feedback" role="status">{message}</p>}
      </main>
    </div>
  </div>;
}
