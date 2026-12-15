import { userErrorMessage } from "../../lib/user-errors";
import { useEffect,useState,type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { money } from "../../lib/brand";
import { WorkspaceDrawer } from "../../ui/vitrina/workspace-drawer";
import { AnimatedBackground } from "../../ui/vitrina/motion/animated-background";
import { ReceiptText } from "lucide-react";
import { FinanceMetrics } from "./finance-metrics";
import "../../ui/vitrina/workspace-list.css";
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
 const [revision,setRevision]=useState(0);
 const [loading,setLoading]=useState(true);
 const [loadError,setLoadError]=useState("");
 const [pendingPayment,setPendingPayment]=useState<Expense>();
 useEffect(()=>{
   if(!from||!to||from>to){
     setLoadError("Selecione um período válido.");
     setLoading(false);
     return;
   }
   let active=true;
   setLoading(true);
   setLoadError("");
   const query=db.from("catalog_expenses").select("id,description,amount_cents,due_date,paid_date").eq("store_id",shop).order("due_date",{ascending:tab!=="pagas"}).order("id");
   if(tab==="contas")query.is("paid_date",null);
   if(tab==="pagas")query.not("paid_date","is",null);
   void Promise.all([db.rpc("catalog_finance_summary",{shop,start_date:from,end_date:to}).single(),query.range(page*50,page*50+50)])
     .then(([totals,expenses])=>{
       if(!active)return;
       if(totals.error||expenses.error){setLoadError("Não foi possível carregar o financeiro.");return;}
       if(page>0&&!expenses.data?.length){setPage(page-1);return;}
       setSummary(totals.data as Summary);
       setRows((expenses.data??[]).slice(0,50));
       setHasMore((expenses.data??[]).length>50);
     })
     .catch(()=>{if(active)setLoadError("Não foi possível carregar o financeiro.");})
     .finally(()=>{if(active)setLoading(false);});
   return()=>{active=false;};
 },[db,shop,from,to,tab,page,revision]);
 async function save(event:FormEvent<HTMLFormElement>){
   event.preventDefault();if(busy)return;
   const data=new FormData(event.currentTarget);
   const amount=Math.round(Number(data.get("amount"))*100);
   if(!String(data.get("description")??"").trim()){setError("Informe a descrição.");return;}
   if(!Number.isSafeInteger(amount)||amount<1){setError("Informe um valor válido.");return;}
   setBusy(true);setError("");
   try{
     const values={description:String(data.get("description")).trim(),amount_cents:amount,due_date:String(data.get("due")),paid_date:data.get("paid")?String(data.get("paid_date")||today()):null};
     const result=editing?await db.from("catalog_expenses").update(values).eq("store_id",shop).eq("id",editing.id).select("id").single():await db.from("catalog_expenses").insert({...values,store_id:shop}).select("id").single();
     if(result.error){setError(userErrorMessage(result.error, "Não foi possível salvar a despesa. Confira os campos e tente novamente."));return;}
     setOpen(false);setEditing(undefined);setNotice("Despesa salva.");setPage(0);setRevision(value=>value+1);
   }catch{setError("Não foi possível verificar se a despesa foi salva.");}finally{setBusy(false);}
 }
 async function mark(row:Expense,paid:boolean){
   if(busy)return;setBusy(true);setError("");
   try{const {error}=await db.from("catalog_expenses").update({paid_date:paid?today():null}).eq("store_id",shop).eq("id",row.id).select("id").single();if(error){setError(userErrorMessage(error, "Não foi possível atualizar o pagamento da despesa. Tente novamente."));return;}setPendingPayment(undefined);setNotice(paid?"Conta marcada como paga.":"Conta reaberta.");setRevision(value=>value+1);}catch{setError("Não foi possível verificar se a conta foi atualizada.");}finally{setBusy(false);}
 }
 return <section className="vt-management finance-report catalog-finance">
 <header className="vt-management-heading finance-report-heading"><div><h2>Financeiro do catálogo</h2><p>Somente vendas realizadas entram no faturamento.</p></div><button className="vt-management-primary" type="button" onClick={()=>{setEditing(undefined);setError("");setOpen(true);}}>Nova despesa</button></header>
 <div className="vt-toolbar finance-period-controls"><label>Data inicial<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label>Data final<input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label><button type="button" className="vt-secondary" onClick={()=>{setFrom("2000-01-01");setTo(today());}}>Todo o período</button></div>
 {loadError&&<p role="alert">{loadError}</p>}<p role="status">{notice}</p>
 {!loading&&!loadError&&summary&&<FinanceMetrics items={[
 {label:"Faturamento total no período",value:money(Number(summary.revenue_cents)),detail:"Vendas confirmadas"},
 {label:"Vendas realizadas",value:summary.sale_count,detail:"Quantidade confirmada"},
 {label:"Despesas pagas no período",value:money(Number(summary.paid_expenses_cents)),detail:"Contas quitadas"},
 {label:"Saldo de receitas menos despesas pagas",value:money(Number(summary.revenue_cents)-Number(summary.paid_expenses_cents)),detail:"Saldo operacional do período"},
 {label:"Contas a pagar (todas)",value:money(Number(summary.open_cents)),detail:"Despesas em aberto"},
 {label:"Contas vencidas",value:money(Number(summary.overdue_cents)),detail:"Valores com prazo vencido"}
 ]}/>}
 <div className="finance-tabs vitrina-segments" role="group" aria-label="Áreas do financeiro"><AnimatedBackground activeId={tab}>{([["resumo","Todas as despesas"],["contas","Contas a pagar"],["pagas","Contas pagas"]] as const).map(([id,label])=><button type="button" key={id} data-id={id} aria-pressed={tab===id} onClick={()=>{setTab(id);setPage(0);}}>{label}</button>)}</AnimatedBackground></div>
 <div className="vt-list" aria-busy={loading}>{loading ? <div className="products-skeleton" role="status" aria-label="Carregando despesas">
 {Array.from({length:4},(_,i)=><span key={i} aria-hidden="true"/>)}
 </div> : loadError ? <div className="products-empty"><button type="button" className="vt-secondary" onClick={()=>setRevision(value=>value+1)}>Tentar novamente</button></div> : rows.length?<div className="vt-scroll"><table data-expense-table role="table" aria-label="Despesas do catálogo"><thead role="rowgroup"><tr role="row"><th scope="col" role="columnheader">Despesa</th><th scope="col" role="columnheader">Valor</th><th scope="col" role="columnheader">Vencimento</th><th scope="col" role="columnheader">Status</th><th scope="col" role="columnheader" data-table-actions>Ações</th></tr></thead><tbody role="rowgroup">{rows.map(row=><tr key={row.id} role="row"><th scope="row" role="rowheader">{row.description}</th><td role="cell" data-expense-field="Valor">{money(Number(row.amount_cents))}</td><td role="cell" data-expense-field="Vencimento">{dateLabel(row.due_date)}</td><td role="cell" data-expense-field="Status">{row.paid_date?"Paga em "+dateLabel(row.paid_date):row.due_date<today()?"Vencida":"A pagar"}</td><td role="cell" data-table-actions><div className="vt-actions" data-table-action-group><button type="button" className="vt-secondary" disabled={busy} onClick={()=>{setEditing(row);setError("");setOpen(true);}}>Editar</button><button type="button" disabled={busy} onClick={()=>{setError("");setPendingPayment(row);}}>{row.paid_date?"Reabrir":"Marcar como paga"}</button></div></td></tr>)}</tbody></table></div>:<div className="products-empty"><ReceiptText size={22} aria-hidden="true"/><p>Nenhuma despesa nesta lista.</p></div>}
 {!loading&&!loadError&&(rows.length>0||page>0)&&<nav className="vt-pagination" aria-label="Paginação de despesas"><button type="button" className="vt-secondary" disabled={!page} onClick={()=>setPage(v=>v-1)}>Anterior</button><span>Página {page+1}</span><button type="button" className="vt-secondary" disabled={!hasMore} onClick={()=>setPage(v=>v+1)}>Próxima</button></nav>}</div>
 <p className="finance-note">As despesas são lançamentos manuais. O saldo mostrado não representa lucro contábil nem saldo bancário.</p>
 {open&&<WorkspaceDrawer description="Registre valores, vencimento e pagamento da despesa." title={editing?"Editar despesa":"Nova despesa"} busy={busy} onClose={()=>setOpen(false)}><form onSubmit={save}><label>Descrição<input name="description" required maxLength={160} defaultValue={editing?.description}/></label><label>Valor (R$)<input name="amount" type="number" min=".01" step=".01" required defaultValue={editing?Number(editing.amount_cents)/100:undefined}/></label><label>Vencimento<input name="due" type="date" required defaultValue={editing?.due_date??today()}/></label><label className="finance-paid-check"><input name="paid" type="checkbox" defaultChecked={!!editing?.paid_date}/> Já paga</label><label>Data do pagamento (se paga)<input name="paid_date" type="date" max={today()} defaultValue={editing?.paid_date??today()}/></label>{error&&<p role="alert">{error}</p>}<footer><button type="button" className="vt-secondary" disabled={busy} onClick={()=>setOpen(false)}>Cancelar</button><button disabled={busy}>Salvar despesa</button></footer></form></WorkspaceDrawer>}
 {pendingPayment&&<WorkspaceDrawer title={pendingPayment.paid_date?"Reabrir conta":"Confirmar pagamento"} description={pendingPayment.description} busy={busy} onClose={()=>setPendingPayment(undefined)}>
   <p>{money(Number(pendingPayment.amount_cents))} · Vencimento em {dateLabel(pendingPayment.due_date)}</p>
   {error&&<p role="alert">{error}</p>}
   <footer><button type="button" className="vt-secondary" disabled={busy} onClick={()=>setPendingPayment(undefined)}>Cancelar</button>
     <button type="button" disabled={busy} onClick={()=>void mark(pendingPayment,!pendingPayment.paid_date)}>{busy?"Salvando…":pendingPayment.paid_date?"Reabrir conta":"Confirmar pagamento"}</button></footer>
 </WorkspaceDrawer>}
 </section>;
}
