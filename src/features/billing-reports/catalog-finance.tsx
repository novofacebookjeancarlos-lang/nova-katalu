import { useCallback,useEffect,useState,type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { money } from "../../lib/brand";
import { Dialog } from "../../ui/vitrina/dialog";
import "./sales-report.css";
import "../../ui/vitrina/management.css";
type Expense={id:string;description:string;amount_cents:number;due_date:string;paid_date:string|null};
type Summary={revenue_cents:number;sale_count:number;paid_expenses_cents:number;open_cents:number;overdue_cents:number};
const today=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const dateLabel=(date:string)=>date.split("-").reverse().join("/");
export function CatalogFinance({db,shop}:{db:SupabaseClient;shop:string}){
 const [from,setFrom]=useState(()=>today().slice(0,7)+"-01");
 const [to,setTo]=useState(today);
 const [tab,setTab]=useState<"resumo"|"contas"|"pagas">("resumo");
 const [summary,setSummary]=useState<Summary>();
 const [rows,setRows]=useState<Expense[]>([]);
 const [page,setPage]=useState(0);
 const [hasMore,setHasMore]=useState(false);
 const [error,setError]=useState("");
 const [busy,setBusy]=useState(false);
 const [open,setOpen]=useState(false);
 const [editing,setEditing]=useState<Expense>();
 const [notice,setNotice]=useState("");
 const load=useCallback(async()=>{
   if(from>to){setError("Selecione um período válido.");return;}
   setError("");
   const query=db.from("catalog_expenses").select("id,description,amount_cents,due_date,paid_date").eq("store_id",shop).order("due_date",{ascending:tab!=="pagas"}).order("id");
   if(tab==="contas")query.is("paid_date",null);
   if(tab==="pagas")query.not("paid_date","is",null);
   const [a,b]=await Promise.all([db.rpc("catalog_finance_summary",{shop,start_date:from,end_date:to}).single(),query.range(page*50,page*50+50)]);
   if(a.error||b.error){setError("Não foi possível carregar o financeiro.");return;}
   setSummary(a.data as Summary);setRows((b.data??[]).slice(0,50));setHasMore((b.data??[]).length>50);
 },[db,shop,from,to,tab,page]);
 useEffect(()=>{void load();},[load]);
 async function save(event:FormEvent<HTMLFormElement>){
   event.preventDefault();if(busy)return;
   const data=new FormData(event.currentTarget);
   const amount=Math.round(Number(data.get("amount"))*100);
   if(!Number.isSafeInteger(amount)||amount<1){setError("Informe um valor válido.");return;}
   setBusy(true);setError("");
   try{
     const values={description:String(data.get("description")).trim(),amount_cents:amount,due_date:String(data.get("due")),paid_date:data.get("paid")?String(data.get("paid_date")||today()):null};
     const result=editing?await db.from("catalog_expenses").update(values).eq("store_id",shop).eq("id",editing.id).select("id").single():await db.from("catalog_expenses").insert({...values,store_id:shop}).select("id").single();
     if(result.error){setError(result.error.message);return;}
     setOpen(false);setEditing(undefined);setNotice("Despesa salva.");setPage(0);await load();
   }finally{setBusy(false);}
 }
 async function mark(row:Expense,paid:boolean){
   if(busy)return;setBusy(true);setError("");
   try{const {error}=await db.from("catalog_expenses").update({paid_date:paid?today():null}).eq("store_id",shop).eq("id",row.id).select("id").single();if(error){setError(error.message);return;}setNotice(paid?"Conta marcada como paga.":"Conta reaberta.");await load();}finally{setBusy(false);}
 }
 return <section className="vt-management finance-report">
 <header><div><h2>Financeiro do catálogo</h2><p>Somente vendas realizadas entram no faturamento.</p></div><button type="button" onClick={()=>{setEditing(undefined);setOpen(true);}}>Nova despesa</button></header>
 <div className="vt-toolbar"><label>Data inicial<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label>Data final<input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label><button type="button" className="vt-secondary" onClick={()=>{setFrom("2000-01-01");setTo(today());}}>Todo o período</button></div>
 {error&&<p role="alert">{error}</p>}<p role="status">{notice}</p>
 {summary&&<dl className="finance-metrics"><div><dt>Faturamento total no período</dt><dd>{money(Number(summary.revenue_cents))}</dd></div><div><dt>Vendas realizadas</dt><dd>{summary.sale_count}</dd></div><div><dt>Despesas pagas no período</dt><dd>{money(Number(summary.paid_expenses_cents))}</dd></div><div><dt>Saldo de receitas menos despesas pagas</dt><dd>{money(Number(summary.revenue_cents)-Number(summary.paid_expenses_cents))}</dd></div><div><dt>Contas a pagar (todas)</dt><dd>{money(Number(summary.open_cents))}</dd></div><div><dt>Contas vencidas</dt><dd>{money(Number(summary.overdue_cents))}</dd></div></dl>}
 <div className="vt-toolbar" aria-label="Áreas do financeiro">{([["resumo","Todas as despesas"],["contas","Contas a pagar"],["pagas","Contas pagas"]] as const).map(([id,label])=><button type="button" key={id} className={tab===id?undefined:"vt-secondary"} aria-pressed={tab===id} onClick={()=>{setTab(id);setPage(0);}}>{label}</button>)}</div>
 <div className="vt-list">{rows.length?<div className="vt-scroll"><table><thead><tr><th>Despesa</th><th>Valor</th><th>Vencimento</th><th>Status</th><th>Ações</th></tr></thead><tbody>{rows.map(row=><tr key={row.id}><th scope="row">{row.description}</th><td>{money(Number(row.amount_cents))}</td><td>{dateLabel(row.due_date)}</td><td>{row.paid_date?"Paga em "+dateLabel(row.paid_date):row.due_date<today()?"Vencida":"A pagar"}</td><td><div className="vt-actions"><button type="button" className="vt-secondary" disabled={busy} onClick={()=>{setEditing(row);setOpen(true);}}>Editar</button><button type="button" disabled={busy} onClick={()=>void mark(row,!row.paid_date)}>{row.paid_date?"Reabrir":"Marcar como paga"}</button></div></td></tr>)}</tbody></table></div>:<p>Nenhuma despesa nesta lista.</p>}
 <div className="vt-toolbar"><button type="button" className="vt-secondary" disabled={!page} onClick={()=>setPage(v=>v-1)}>Anterior</button><span>Página {page+1}</span><button type="button" className="vt-secondary" disabled={!hasMore} onClick={()=>setPage(v=>v+1)}>Próxima</button></div></div>
 <p className="finance-note">As despesas são lançamentos manuais. O saldo mostrado não representa lucro contábil nem saldo bancário.</p>
 {open&&<Dialog title={editing?"Editar despesa":"Nova despesa"} busy={busy} onClose={()=>setOpen(false)}><form onSubmit={save}><label>Descrição<input name="description" required maxLength={160} defaultValue={editing?.description}/></label><label>Valor (R$)<input name="amount" type="number" min=".01" step=".01" required defaultValue={editing?Number(editing.amount_cents)/100:undefined}/></label><label>Vencimento<input name="due" type="date" required defaultValue={editing?.due_date??today()}/></label><label><input name="paid" type="checkbox" defaultChecked={!!editing?.paid_date}/> Já paga</label><label>Data do pagamento (se paga)<input name="paid_date" type="date" max={today()} defaultValue={editing?.paid_date??today()}/></label>{error&&<p role="alert">{error}</p>}<footer><button type="button" className="vt-secondary" disabled={busy} onClick={()=>setOpen(false)}>Cancelar</button><button disabled={busy}>Salvar despesa</button></footer></form></Dialog>}
 </section>;
}
