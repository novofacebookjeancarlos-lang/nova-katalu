import "../components/remote-ui.css";
import { BrandLink } from "../components/brand-link";
import { createFileRoute } from "@tanstack/react-router";
import { useCallback,useEffect,useState } from "react";
import { useSession } from "../lib/session";
import { money } from "../lib/brand";
export const Route = createFileRoute("/control")({component:Control,ssr:false});
type Shop = {id:string;slug:string;email:string;suspended_at:string|null;subscription:string|null;paid_until:string|null};
type Charge = {provider_payment_id:string;store_id:string;amount_cents:number;status:string;due_on:string};
type Event = {id:string;store_id:string;actor_id:string;action:string;reason:string;occurred_at:string};

function Control() {
  const {db,session} = useSession();
  const [allowed,setAllowed] = useState<boolean>();
  const [shops,setShops] = useState<Shop[]>([]);
  const [charges,setCharges] = useState<Charge[]>([]);
  const [events,setEvents] = useState<Event[]>([]);
  const [search,setSearch] = useState("");
  const [filter,setFilter] = useState("");
  const [message,setMessage] = useState("");
  const [busy,setBusy] = useState(false);
  const load = useCallback(async () => {
    if (!db || !session) return;
    const role = await db.rpc("is_platform_admin");
    setAllowed(!role.error && role.data === true);
    if (role.error || !role.data) return;
    const [s,c,e] = await Promise.all([
      db.rpc("control_stores"),
      db.from("billing_charges").select("provider_payment_id,store_id,amount_cents,status,due_on").order("due_on",{ascending:false}).limit(200),
      db.from("admin_events").select("id,store_id,actor_id,action,reason,occurred_at").order("occurred_at",{ascending:false}).limit(100),
    ]);
    setShops(s.data ?? []);setCharges(c.data ?? []);setEvents(e.data ?? []);
    const error = s.error ?? c.error ?? e.error;
    if (error) setMessage(error.message);
  },[db,session]);
  useEffect(() => {void load();},[load]);

  return <main className="shell control-shell"><nav className="row"><BrandLink /><a href="/painel">Painel</a></nav><h1>Control</h1>
    {!db ? <p>Banco indisponível.</p> : session === undefined || (session && allowed === undefined) ? <p role="status">Carregando…</p> :
      !session ? <p><a href="/acesso">Entre com uma conta autorizada</a></p> : !allowed ? <p>Acesso reservado a administradores.</p> : <>
      <section className="card"><h2>Visão geral</h2><p>{shops.length} lojas · {shops.filter(s=>s.subscription==="active"&&!s.suspended_at).length} ativas</p><p>Recebido nas cobranças exibidas: {money(charges.filter(c=>c.status==="paid").reduce((sum,c)=>sum+c.amount_cents,0))}</p></section>
      <section className="card"><h2>Lojas e proprietários</h2>
        <div className="form-grid"><label>Buscar por loja ou e-mail<input value={search} onChange={e=>setSearch(e.target.value)}/></label>
        <label>Situação<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="">Todas</option><option value="active">Ativas</option><option value="suspended">Suspensas</option><option value="pending">Pendentes</option></select></label></div>
        {shops.filter(s=>`${s.slug} ${s.email}`.toLowerCase().includes(search.trim().toLowerCase())&&(!filter||(s.suspended_at?"suspended":s.subscription??"pending")===filter)).map(s=><article className="card" key={s.id}>
          <h3>{s.slug}</h3><p>{s.email} · {s.suspended_at?"Suspensa pelo Control":s.subscription??"Sem assinatura"}</p>
          <form onSubmit={async e=>{
            e.preventDefault();
            const reason=String(new FormData(e.currentTarget).get("reason")??"");
            setBusy(true);
            try {const {error}=await db.rpc("control_store_status",{shop:s.id,suspended:!s.suspended_at,reason});
              if(error)throw error;
              setMessage("Situação atualizada e registrada.");await load();
            } catch(error){setMessage(error instanceof Error?error.message:"Não foi possível atualizar.");}
            finally {setBusy(false);}
          }}><label>Motivo<input name="reason" minLength={5} maxLength={300} required/></label>
          <button disabled={busy}>{s.suspended_at?"Reativar loja":"Suspender loja"}</button></form>
        </article>)}
        {!shops.length && <p>Nenhuma loja cadastrada.</p>}
      </section>
      <section className="card"><h2>Cobranças de assinatura</h2>{charges.length ? <ul>{charges.map(c=><li key={c.provider_payment_id}>{c.due_on} · {shops.find(s=>s.id===c.store_id)?.slug??c.store_id} · {c.status} · {money(c.amount_cents)}</li>)}</ul> : <p>Nenhuma cobrança registrada.</p>}</section>
      <section className="card"><h2>Histórico administrativo</h2>{events.length ? <ul>{events.map(e=><li key={e.id}>{new Date(e.occurred_at).toLocaleString("pt-BR")} · {e.action} · {e.reason} · operador {e.actor_id}</li>)}</ul> : <p>Nenhuma alteração registrada.</p>}</section>
    </>}
    <p role="status">{message}</p>
  </main>;
}
