import {useActionLock} from "../../ui/vitrina/primitives";
import { userErrorMessage } from "../../lib/user-errors";
import { useEffect,useState,type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { money } from "../../lib/brand";
import { UiIsland, Stack, PageHeader, Card, Button, Input, Field, Choice, Dialog, Skeleton, DataList, Badge, InlineNotice, State } from "../../ui";
import { WorkspaceActions } from "../../ui/patterns/layout";

import { ReceiptText } from "lucide-react";
import { FinanceMetrics } from "./finance-metrics";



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
 const lock=useActionLock();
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
   if(!lock.acquire())return;setBusy(true);setError("");
   try{
     const values={description:String(data.get("description")).trim(),amount_cents:amount,due_date:String(data.get("due")),paid_date:data.get("paid")?String(data.get("paid_date")||today()):null};
     const result=editing?await db.from("catalog_expenses").update(values).eq("store_id",shop).eq("id",editing.id).select("id").single():await db.from("catalog_expenses").insert({...values,store_id:shop}).select("id").single();
     if(result.error){setError(userErrorMessage(result.error, "Não foi possível salvar a despesa. Confira os campos e tente novamente."));return;}
     setOpen(false);setEditing(undefined);setNotice("Despesa salva.");setPage(0);setRevision(value=>value+1);
   }catch{setError("Não foi possível verificar se a despesa foi salva.");}finally{lock.release();setBusy(false);}
 }
 async function mark(row:Expense,paid:boolean){
   if(busy||!lock.acquire())return;setBusy(true);setError("");
   try{const {error}=await db.from("catalog_expenses").update({paid_date:paid?today():null}).eq("store_id",shop).eq("id",row.id).select("id").single();if(error){setError(userErrorMessage(error, "Não foi possível atualizar o pagamento da despesa. Tente novamente."));return;}setPendingPayment(undefined);setNotice(paid?"Conta marcada como paga.":"Conta reaberta.");setRevision(value=>value+1);}catch{setError("Não foi possível verificar se a conta foi atualizada.");}finally{lock.release();setBusy(false);}
 }
 return <UiIsland><Stack><PageHeader title="Financeiro do catálogo" description="Somente vendas realizadas entram no faturamento." action={<Button variant="primary" onClick={()=>{setEditing(undefined);setError("");setOpen(true);}}>Nova despesa</Button>}/>
 <Card><div className="pt-form-grid"><Field label="Data inicial"><Input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></Field><Field label="Data final"><Input type="date" value={to} onChange={e=>setTo(e.target.value)}/></Field></div><WorkspaceActions><Button onClick={()=>{setFrom("2000-01-01");setTo(today());}}>Todo o período</Button></WorkspaceActions></Card>
 {loadError&&<InlineNotice tone="danger">{loadError}</InlineNotice>}{notice&&<InlineNotice tone="success">{notice}</InlineNotice>}
 {!loading&&!loadError&&summary&&<FinanceMetrics items={[
 {label:"Faturamento total no período",value:money(Number(summary.revenue_cents)),detail:"Vendas confirmadas"},
 {label:"Vendas realizadas",value:summary.sale_count,detail:"Quantidade confirmada"},
 {label:"Despesas pagas no período",value:money(Number(summary.paid_expenses_cents)),detail:"Contas quitadas"},
 {label:"Saldo de receitas menos despesas pagas",value:money(Number(summary.revenue_cents)-Number(summary.paid_expenses_cents)),detail:"Saldo operacional do período"},
 {label:"Contas a pagar (todas)",value:money(Number(summary.open_cents)),detail:"Despesas em aberto"},
 {label:"Contas vencidas",value:money(Number(summary.overdue_cents)),detail:"Valores com prazo vencido"}
 ]}/>}
 <Card title="Despesas"><div role="group" aria-label="Áreas do financeiro" className="pt-workspace-actions">{([["resumo","Todas as despesas"],["contas","Contas a pagar"],["pagas","Contas pagas"]] as const).map(([id,label])=><Button key={id} variant={tab===id?"primary":"secondary"} aria-pressed={tab===id} onClick={()=>{setTab(id);setPage(0);}}>{label}</Button>)}</div>
 {loading?<Skeleton label="Carregando despesas"/>:loadError?<State kind="error" title="Não foi possível carregar despesas" description={loadError} action={<Button onClick={()=>setRevision(value=>value+1)}>Tentar novamente</Button>}/>:rows.length?<div className="pt-finance-expenses"><DataList caption="Despesas do catálogo" rows={rows} rowKey={row=>row.id} columns={[
 {key:"description",label:"Despesa",render:row=><strong>{row.description}</strong>},{key:"amount",label:"Valor",render:row=>money(Number(row.amount_cents))},{key:"due",label:"Vencimento",render:row=>dateLabel(row.due_date)},{key:"status",label:"Status",render:row=><Badge tone={row.paid_date?"success":row.due_date<today()?"danger":"warning"}>{row.paid_date?"Paga em "+dateLabel(row.paid_date):row.due_date<today()?"Vencida":"A pagar"}</Badge>},{key:"actions",label:"Ações",render:row=><WorkspaceActions><Button disabled={busy} onClick={()=>{setEditing(row);setError("");setOpen(true);}}>Editar</Button><Button variant="primary" disabled={busy} onClick={()=>{setError("");setPendingPayment(row);}}>{row.paid_date?"Reabrir":"Marcar como paga"}</Button></WorkspaceActions>}
 ]}/></div>:<State kind="empty" title="Nenhuma despesa nesta lista" description="Cadastre uma despesa ou altere os filtros."/>}
 {!loading&&!loadError&&(rows.length>0||page>0)&&<nav className="pt-workspace-actions" aria-label="Paginação de despesas"><Button disabled={!page} onClick={()=>setPage(v=>v-1)}>Anterior</Button><span>Página {page+1}</span><Button disabled={!hasMore} onClick={()=>setPage(v=>v+1)}>Próxima</Button></nav>}</Card>
 <p className="ui-muted">As despesas são lançamentos manuais. O saldo mostrado não representa lucro contábil nem saldo bancário.</p>
 {open&&<Dialog open description="Registre valores, vencimento e pagamento da despesa." title={editing?"Editar despesa":"Nova despesa"} busy={busy} onClose={()=>setOpen(false)}><form className="pt-workspace-form" onSubmit={save}><label className="pt-form-label">Descrição<Input name="description" required maxLength={160} defaultValue={editing?.description}/></label><label className="pt-form-label">Valor (R$)<Input name="amount" type="number" min=".01" step=".01" required defaultValue={editing?Number(editing.amount_cents)/100:undefined}/></label><label className="pt-form-label">Vencimento<Input name="due" type="date" required defaultValue={editing?.due_date??today()}/></label><Choice name="paid" defaultChecked={!!editing?.paid_date} label="Já paga"/><label className="pt-form-label">Data do pagamento (se paga)<Input name="paid_date" type="date" max={today()} defaultValue={editing?.paid_date??today()}/></label>{error&&<p role="alert">{error}</p>}<WorkspaceActions><Button type="button" disabled={busy} onClick={()=>setOpen(false)}>Cancelar</Button><Button type="submit" variant="primary" busy={busy}>Salvar despesa</Button></WorkspaceActions></form></Dialog>}
 {pendingPayment&&<Dialog open title={pendingPayment.paid_date?"Reabrir conta":"Confirmar pagamento"} description={pendingPayment.description} busy={busy} onClose={()=>setPendingPayment(undefined)}>
   <p>{money(Number(pendingPayment.amount_cents))} · Vencimento em {dateLabel(pendingPayment.due_date)}</p>
   {error&&<p role="alert">{error}</p>}
   <WorkspaceActions><Button type="button" disabled={busy} onClick={()=>setPendingPayment(undefined)}>Cancelar</Button>
     <Button type="button" variant="primary" disabled={busy} onClick={()=>void mark(pendingPayment,!pendingPayment.paid_date)}>{busy?"Salvando…":pendingPayment.paid_date?"Reabrir conta":"Confirmar pagamento"}</Button></WorkspaceActions>
 </Dialog>}
 </Stack></UiIsland>;
}
