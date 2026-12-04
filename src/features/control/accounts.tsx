import { ActionFeedback } from "../../ui/vitrina/action-feedback";
import {useEffect,useState,type FormEvent} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {UsersRound,UserRound,Store,ShieldOff,Search} from "lucide-react";
import {Metric,LoadingState} from "../../ui/vitrina/dashboard";
import {WorkspaceDrawer} from "../../ui/vitrina/workspace-drawer";
import {money} from "../../lib/brand";
import {Registry} from "./views";
import {detailHref} from "./insights";
import {runAccountOperation} from "./accounts-client";
import {AdvancedAccountActions} from "./advanced-account-actions";
import {accountOperation,accountStatus,operationsLabel,subscriptionLabel,type AccountPage,type AccountRow} from "./accounts-contracts";
import "./accounts.css";
const dt=(v:string|null)=>v?new Date(v).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo",dateStyle:"short",timeStyle:"short"}):"—";
const due=(v:string|null)=>v?new Date(v+"T12:00:00Z").toLocaleDateString("pt-BR",{timeZone:"UTC"}):"—";
type Mode="users"|"security"|"subscriptions";
type Action="invite"|"edit_name"|"edit_email"|"reset_password"|"suspend"|"reactivate"|"revoke_sessions"|"delete";
const filters=[["","Todos"],["with_store","Com loja"],["without_store","Sem loja"],["active","Ativos"],["expired","Vencidos"],["pending","Pendentes"],["blocked","Suspensos"],["admin","Administradores"]];
export function Accounts({db,mode="users"}:{db:SupabaseClient;mode?:Mode}){
 const [search,setSearch]=useState(""),[term,setTerm]=useState(""),[filter,setFilter]=useState(mode==="security"?"admin":mode==="subscriptions"?"with_store":""),[page,setPage]=useState(1),[retry,setRetry]=useState(0);
 const [data,setData]=useState<AccountPage>(),[loading,setLoading]=useState(true),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [selected,setSelected]=useState<AccountRow>(),[action,setAction]=useState<Action>(),[busy,setBusy]=useState(false),[problem,setProblem]=useState("");
 useEffect(()=>{let current=true;setLoading(true);setError("");void Promise.resolve(db.rpc("control_accounts",{search_text:term,filter_status:filter,page_number:page})).then(({data,error})=>{if(error)throw error;if(current)setData(data as AccountPage);}).catch(()=>{if(current){setData(undefined);setError("Não foi possível carregar os usuários.");}}).finally(()=>{if(current)setLoading(false);});return()=>{current=false;};},[db,term,filter,page,retry]);
 function select(row:AccountRow){setSelected(row);setAction(undefined);setProblem("");}
 function start(next:Action){setAction(next);setProblem("");}
 function close(){if(!busy){setSelected(undefined);setAction(undefined);setProblem("");}}
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();if(!action||busy)return;
  const values=new FormData(event.currentTarget),reason=String(values.get("reason")??"").trim();
  const payload:Record<string,unknown>={op:action,reason,...(selected?{target:selected.id}:{})};
  if(action==="invite"||action==="edit_email")payload.email=String(values.get("email")??"");
  if(action==="edit_name")payload.name=String(values.get("name")??"");
  if(action==="reset_password"){payload.password=String(values.get("password")??"");if(payload.password!==values.get("repeat")){setProblem("As senhas precisam ser iguais.");return;}}
  if(action==="delete"&&values.get("confirmation")!==selected?.email){setProblem("Digite o e-mail exato da conta para confirmar.");return;}
  const parsed=accountOperation.safeParse(payload);if(!parsed.success){setProblem("Confira os campos e informe um motivo de 5 a 300 caracteres.");return;}
  setBusy(true);setProblem("");setNotice("");
  try{const response=await runAccountOperation(db,parsed.data);setNotice(response.message);setSelected(undefined);setAction(undefined);setPage(1);setRetry(n=>n+1);}
  catch(e){setProblem(e instanceof Error?e.message:"Não foi possível concluir.");setRetry(n=>n+1);}
  finally{setBusy(false);}
 }
 const accountLabel=(u:AccountRow)=>u.blocked?"Suspensa":u.confirmed?"Ativa":"E-mail pendente";
 const title=mode==="security"?"Administradores e segurança":mode==="subscriptions"?"Assinaturas e vigência":"Usuários cadastrados";
 return <section className="control-report account-registry" aria-label={title}>
  <div className="ctrl-registry-head"><div><h2>{title}</h2><p>{mode==="security"?"Consulte administradores e sessões; contas administrativas são protegidas.":mode==="subscriptions"?"Acompanhe o contrato base e a vigência real, sem alterar cobranças confirmadas.":"Todas as contas, inclusive quem ainda não criou uma loja."}</p></div>{mode==="users"&&<button type="button" className="control-secondary" onClick={()=>{setSelected(undefined);start("invite");}}>Convidar usuário</button>}</div>
  {data&&<div className="kd-metrics" data-columns="4"><Metric label="Contas" value={data.counts.all} icon={<UsersRound size={18}/>}/><Metric label="Com loja" value={data.counts.with_store} icon={<Store size={18}/>}/><Metric label="Sem loja" value={data.counts.without_store} icon={<UserRound size={18}/>}/><Metric label="Suspensas" value={data.counts.blocked} icon={<ShieldOff size={18}/>}/></div>}
  <form className="ctrl-filter-panel account-filters" onSubmit={event=>{
    event.preventDefault();
    setTerm(search.trim());
    setPage(1);
  }}>
   <label className="ctrl-search">
    <Search size={17} aria-hidden="true"/>
    <input type="search" aria-label="Buscar usuários" placeholder="Nome, e-mail ou loja"
      maxLength={254} value={search} onChange={event=>setSearch(event.target.value)}/>
   </label>
   <label className="account-filter-status">
    Situação
    <select value={filter} onChange={event=>{setFilter(event.target.value);setPage(1);}}>
     {filters.map(([key,label])=><option key={key} value={key}>{label}</option>)}
    </select>
   </label>
   <div className="account-filter-buttons">
    <button className="control-secondary" type="submit">Buscar</button>
    <button className="control-secondary" type="button" onClick={()=>{
      setSearch("");
      setTerm("");
      setFilter("");
      setPage(1);
    }}>Limpar</button>
   </div>
  </form>
  <ActionFeedback kind="info" message={notice}/>{error&&<div role="alert">{error} <button type="button" className="control-secondary" onClick={()=>setRetry(n=>n+1)}>Tentar novamente</button></div>}
  {loading?<LoadingState label="Consultando contas"/>:data&&<Registry pagination={{page,total:data.total,onPageChange:setPage}} key={term+"|"+filter+"|"+page} pageSize={30} columns={["Usuário","Loja","Conta","Assinatura","Vencimento","Sessões","Ações"]} empty="Nenhum usuário encontrado." rows={data.rows.map(u=>({id:u.id,sortValues:[u.email,u.slug??"",accountLabel(u),accountStatus[u.store_status]??"",u.paid_until??"",u.sessions,""],cells:[<div><strong>{u.name||u.email}</strong><small className="account-meta">{u.email}{u.administrator?" · Administrador":""}</small></div>,u.slug?<a href={detailHref(u.slug)}>{u.slug}</a>:"Sem loja",<span className="control-badge" data-status={u.blocked?"suspended":u.confirmed?"active":"pending"}>{accountLabel(u)}</span>,<div>{accountStatus[u.store_status]??"Pendente"}<small className="account-meta">{u.subscription?subscriptionLabel[u.subscription]??"Não identificada":"Sem assinatura"}{u.monthly_cents!=null?" · "+money(u.monthly_cents):""}</small></div>,due(u.paid_until),u.sessions,<button type="button" className="control-secondary" onClick={()=>select(u)}>Gerenciar</button>]}))}/>}
  {(selected||action==="invite")&&<WorkspaceDrawer title={action?operationsLabel[action]:"Detalhes da conta"} description={selected?.email??"Envie um convite para o novo usuário."} busy={busy} onClose={close}>
   {selected&&<dl className="control-detail-list account-details"><div><dt>Nome</dt><dd>{selected.name||"Não informado"}</dd></div><div><dt>Conta</dt><dd>{accountLabel(selected)}</dd></div><div><dt>Cadastro</dt><dd>{dt(selected.created_at)}</dd></div><div><dt>Último acesso</dt><dd>{dt(selected.last_sign_in_at)}</dd></div><div><dt>Loja</dt><dd>{selected.slug?<a href={detailHref(selected.slug)}>{selected.slug}</a>:"Sem loja vinculada"}</dd></div><div><dt>Vencimento</dt><dd>{due(selected.paid_until)}</dd></div><div><dt>Sessões registradas</dt><dd>{selected.sessions}</dd></div>{selected.block_reason&&<div><dt>Motivo da suspensão</dt><dd>{selected.block_reason}</dd></div>}</dl>}
   {!action&&selected&&<>{selected.administrator?<p>Conta administrativa protegida contra edição, suspensão e exclusão neste painel.</p>:<div className="account-actions">{(["edit_name","edit_email","reset_password",selected.blocked?"reactivate":"suspend","revoke_sessions","delete"] as Action[]).map(a=><button key={a} type="button" className="control-secondary" data-danger={a==="delete"||a==="suspend" ? true : undefined} disabled={a==="delete"&&!!selected.store_id||a==="edit_email"&&selected.blocked} onClick={()=>start(a)}>{operationsLabel[a]}</button>)}</div>}{selected.store_id&&<p>Para excluir uma conta com loja, é necessário encerrar os contratos e tratar os dados vinculados. A suspensão não apaga registros.</p>}</>}
   {!action&&selected&&<AdvancedAccountActions key={selected.id} db={db} account={selected} onDone={message=>{setNotice(message);setSelected(undefined);setAction(undefined);setPage(1);setRetry(n=>n+1);}}/>}
   {action&&<form key={action} onSubmit={submit}>
    {action==="invite"||action==="edit_email"?<label>E-mail<input name="email" type="email" required maxLength={254} defaultValue={action==="edit_email"?selected?.email:""}/></label>:null}
    {action==="edit_name"&&<label>Nome<input name="name" required minLength={2} maxLength={120} defaultValue={selected?.name}/></label>}
    {action==="reset_password"&&<><label>Nova senha<input name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={128}/></label><label>Repita a senha<input name="repeat" type="password" autoComplete="new-password" required minLength={12} maxLength={128}/></label><p>A senha anterior não é exibida. As sessões serão encerradas.</p></>}
    {action==="suspend"&&<p>Bloqueia o acesso e encerra sessões. O e-mail continuará reservado e os dados serão preservados.</p>}
    {action==="delete"&&<><p>Exclusão definitiva da autenticação. O e-mail ficará livre para um novo cadastro.</p><label>Digite o e-mail para confirmar<input name="confirmation" required autoComplete="off"/></label></>}
    <label>Motivo<textarea name="reason" required minLength={5} maxLength={300} rows={3} placeholder="Motivo administrativo (não inclua senhas)"/></label>
    <ActionFeedback kind="error" className="ctrl-error" message={problem}/>
    <footer><button type="button" className="vt-secondary" disabled={busy} onClick={()=>selected?setAction(undefined):close()}>Voltar</button><button type="submit" disabled={busy} className={action==="delete"||action==="suspend"?"vt-danger":undefined}>{busy?"Executando…":"Confirmar "+operationsLabel[action].toLocaleLowerCase("pt-BR")}</button></footer>
   </form>}
  </WorkspaceDrawer>}
 </section>;
}
