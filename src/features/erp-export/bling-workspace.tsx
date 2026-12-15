import {ActionButton,useActionLock} from "../../ui/vitrina/primitives";
import { ArrowDownToLine, ArrowLeft, ArrowRight, Check, Link2, Link2Off, RefreshCw, Settings2 } from "lucide-react";
import { ActionFeedback } from "../../ui/vitrina/action-feedback";
import "../platform-subscription/integration-workspace.css";
import {useCallback,useEffect,useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import type {BlingReturn} from "./bling-return";
import {aiToken} from "../merchant-ai/client";
const callbackErrors = {
 error:"A autorização do Bling não foi concluída. Você pode tentar conectar novamente.",
 credentials:"O Bling recusou as credenciais do aplicativo. Entre em contato com o suporte da Katálu.",
 rate_limited:"O Bling limitou as autorizações. O painel informa quando é possível tentar novamente.",
 oauth_rejected:"O Bling não confirmou a troca da autorização. Tente conectar novamente.",
 storage_error:"O Bling respondeu, mas a Katálu não conseguiu salvar a conexão. Entre em contato com o suporte.",
} as const;
type Item={id:string;name:string;sku:string;priceCents:number;eligible:boolean};
type ConnectionState={
 allowed:boolean;connection:string;retryAt?:string;syncAvailable?:boolean;ordersToReview?:number;
 sync?:{enabled:boolean;contact:string|null;lastSuccess:string|null;lastError:string|null}|null;
};
type Preview={preview:string;items:Item[];page:number;hasMore:boolean};
export function BlingWorkspace({db,callbackResult}:{db:SupabaseClient;callbackResult?:BlingReturn}){
 const [state,setState]=useState<ConnectionState|null>(null),[preview,setPreview]=useState<Preview|null>(null),[selected,setSelected]=useState<string[]>([]),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const [failed,setFailed]=useState(false),[confirmDisconnect,setConfirmDisconnect]=useState(false);
 const [showCallback,setShowCallback]=useState(true);
 const callbackError=callbackResult&&callbackResult in callbackErrors?callbackErrors[callbackResult as keyof typeof callbackErrors]:null;
 const call=useCallback(async<T,>(body?:object)=>{
  const response=await fetch("/api/billing/account?bling=1",{method:body?"POST":"GET",headers:{Authorization:"Bearer "+await aiToken(db),"Content-Type":"application/json"},...(body?{body:JSON.stringify(body)}:{})});
  const data=await response.json();if(!response.ok)throw Error(data.message||"Bling indisponível.");return data as T;
 },[db]);
 const [loading,setLoading]=useState(true);
 const [contact,setContact]=useState<string|null>(null);
 const lock=useActionLock();
 const [operation,setOperation]=useState("");
 const reload=useCallback(async()=>{try{setState(await call<ConnectionState>());return true;}catch(e){setFailed(true);setMessage(e instanceof Error?e.message:"Consulta indisponível.");return false;}finally{setLoading(false);}},[call]);
 useEffect(()=>{void reload();},[reload]);
 async function action(op:"connect"|"disconnect"|"preview"|"import"|"link",page=1){
  if(busy||!lock.acquire())return;setOperation(op);setBusy(true);setFailed(false);setShowCallback(false);setMessage("");
  try{
   if(op==="connect"){const r=await call<{url:string}>({op,confirm:true});window.location.assign(r.url);return;}
   if(op==="disconnect"){await call({op,confirm:true});setPreview(null);setSelected([]);setConfirmDisconnect(false);if(await reload())setMessage("Conta desconectada da Katálu. Para retirar a autorização, remova a Katálu na Central de Extensões do Bling.");}
   if(op==="preview"){setPreview(await call<Preview>({op,page}));setSelected([]);}
   if(op==="link"&&preview){
    const r=await call<{linked:number}>({op,preview:preview.preview,products:selected});
    setMessage(r.linked+" produto(s) com SKU único vinculados.");setSelected([]);
   }
   if(op==="import"&&preview){const r=await call<{results:{status:string}[]}>({op,preview:preview.preview,products:selected});
    const count=r.results.filter(x=>x.status==="imported_draft").length;
    setMessage(count+" produtos criados como rascunho. "+(r.results.length-count)+" já vinculados ou com SKU a revisar.");setSelected([]);}
  }catch(e){setFailed(true);setMessage(e instanceof Error?e.message:"Operação indisponível.");}finally{lock.release();setBusy(false);}
 }
 async function saveSync(enabled:boolean){
  if(busy||!lock.acquire())return;setOperation(enabled?"sync":"pause");setBusy(true);setFailed(false);setShowCallback(false);setMessage("");
  try {
   await call({op:"sync-settings",enabled,contact:(contact??state?.sync?.contact??"").trim()||null});
   setContact(null);if(await reload())setMessage(enabled?"Sincronização ativada.":"Sincronização pausada.");
  }catch(e){setFailed(true);setMessage(e instanceof Error?e.message:"Não foi possível salvar.");}finally{lock.release();setBusy(false);}
 }
 const connected = state?.allowed && state.connection === "connected";
 const connectionLabel = loading ? "Consultando conexão" : !state ? "Consulta indisponível" : !state.allowed ? "Acesso indisponível"
   : connected ? "Conta conectada" : state.connection === "reconnect" ? "Precisa reconectar"
   : state.connection === "connecting" ? "Aguardando autorização" : "Conta não conectada";
 const returnedConnected = showCallback && callbackResult === "connected" && connected;
 const feedback = message || (showCallback && !connected ? callbackError : null)
   || (returnedConnected ? "Conta Bling conectada. Você já pode consultar os produtos." : "")
   || (showCallback && callbackResult === "unavailable" ? "A conexão não pôde ser consultada ao voltar do Bling." : "");

 return <section className="integration-workspace" aria-label="Integração Bling">
   <header className="upgrade-surface integration-panel integration-hero">
     <div className="integration-heading">
       <span className="integration-icon"><Link2 size={22} aria-hidden="true"/></span>
       <div><h2>Conectar ao Bling</h2><p>Traga os produtos do seu Bling para a vitrine e mantenha produtos já vinculados em dia.</p></div>
       <span className="integration-status" data-active={!!connected} role="status">{connectionLabel}</span>
     </div>
     {!loading && !state && <div className="integration-actions"><button type="button" className="upgrade-secondary" onClick={() => { setLoading(true); setFailed(false); setShowCallback(false); setMessage(""); void reload(); }}><RefreshCw size={16} aria-hidden="true"/>Consultar novamente</button></div>}
     {state?.retryAt && <p role="status">Nova tentativa a partir de {new Date(state.retryAt).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"})} (horário de Brasília).</p>}
     {state?.allowed && !connected && <div className="integration-actions">
       <ActionButton type="button" busy={busy&&operation==="connect"} disabled={busy} feedback={{busyLabel:"Conectando…"}} onClick={() => void action("connect")}>{state.connection === "reconnect" ? "Reconectar Bling" : "Autorizar no Bling"}<ArrowRight size={16} aria-hidden="true"/></ActionButton>
       <p>Você vai entrar no Bling, autorizar a Katálu e voltar para esta tela.</p>
     </div>}
     {state && !state.allowed && <p>O Bling ainda está indisponível para esta loja.</p>}
   </header>
   <ActionFeedback kind={failed || !!(showCallback && !connected && callbackError) ? "error" : returnedConnected ? "success" : "info"} message={feedback}/>
   {connected && <>
     <section className="upgrade-surface integration-panel">
       <div className="integration-heading"><span className="integration-icon"><ArrowDownToLine size={20} aria-hidden="true"/></span><div>
         <h3>Produtos do Bling</h3>
         <p>Consulte produtos ativos com SKU. Você pode criar rascunhos para revisar antes de publicar{state.syncAvailable ? " ou vincular itens que já têm o mesmo SKU na Katálu" : ""}.</p>
       </div></div>
       {!preview && <div className="integration-actions"><ActionButton type="button" busy={busy&&operation==="preview"} disabled={busy} feedback={{busyLabel:"Consultando…"}} onClick={() => void action("preview")}><ArrowDownToLine size={17} aria-hidden="true"/>Consultar produtos</ActionButton></div>}
       {preview && <>
         <div className="integration-product-footer"><strong>{selected.length} de 20 selecionados</strong><span>Página {preview.page}</span></div>
         {preview.items.length ? <div className="integration-product-list" role="group" aria-label="Produtos disponíveis no Bling">
           {preview.items.map(item => <label className="integration-product" key={item.id}>
             <input type="checkbox" checked={selected.includes(item.id)} disabled={busy || !item.eligible || !selected.includes(item.id) && selected.length >= 20} onChange={event => setSelected(old => event.target.checked ? [...old, item.id] : old.filter(id => id !== item.id))}/>
             <span><strong>{item.name}</strong><small>{item.sku ? "SKU " + item.sku : "Sem SKU"}{!item.eligible && " · Indisponível para importação"}</small></span>
             <strong className="integration-product-price">{(item.priceCents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</strong>
           </label>)}
         </div> : <p role="status">Nenhum produto encontrado nesta página.</p>}
         <div className="integration-product-footer">
           <div className="integration-actions"><button className="upgrade-secondary" type="button" disabled={busy || preview.page === 1} onClick={() => void action("preview", preview.page - 1)}><ArrowLeft size={16} aria-hidden="true"/>Anterior</button><button className="upgrade-secondary" type="button" disabled={busy || !preview.hasMore} onClick={() => void action("preview", preview.page + 1)}>Próxima<ArrowRight size={16} aria-hidden="true"/></button></div>
           <div className="integration-actions"><ActionButton type="button" busy={busy&&operation==="import"} disabled={busy||!selected.length} feedback={{busyLabel:"Importando…"}} onClick={() => void action("import")}>Importar como rascunho</ActionButton>{state.syncAvailable && <ActionButton variant="secondary" type="button" busy={busy&&operation==="link"} disabled={busy||!selected.length} feedback={{busyLabel:"Vinculando…"}} onClick={() => void action("link")}>Vincular pelo SKU</ActionButton>}</div>
         </div>
       </>}
     </section>
     {state.syncAvailable && <section className="upgrade-surface integration-panel">
       <div className="integration-heading">
         <span className="integration-icon"><Settings2 size={20} aria-hidden="true"/></span>
         <div><h3>Sincronização automática</h3><p>A Katálu atualiza preço, situação e estoque dos produtos vinculados ao Bling.</p></div>
         <span className="integration-status" data-active={!!state.sync?.enabled} data-neutral={!state.sync?.enabled}>{state.sync?.enabled ? "Ativa" : "Pausada"}</span>
       </div>
       {state.sync?.lastSuccess && <p>Última atualização concluída em {new Date(state.sync.lastSuccess).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}.</p>}
       {state.sync?.lastError && <div className="integration-note"><p>A última atualização falhou. Confira a permissão de Estoque no Bling.</p></div>}
       {!!state.ordersToReview && <div className="integration-note"><p>{state.ordersToReview} pedido(s) precisam de conferência no Bling pelo ID da Katálu.</p></div>}
       <form onSubmit={event => { event.preventDefault(); void saveSync(true); }}>
         <label className="integration-form-field">ID do contato para enviar pedidos ao Bling (opcional)
           <input type="text" inputMode="numeric" pattern="[1-9][0-9]{0,14}" maxLength={15} value={contact ?? state.sync?.contact ?? ""} onChange={event => setContact(event.target.value)} aria-describedby="bling-contact-help"/>
           <small id="bling-contact-help">Deixe em branco para sincronizar só produtos. Para enviar pedidos, use um contato dedicado no Bling.</small>
         </label>
         <div className="integration-note"><strong>Se você enviar pedidos</strong><p>A Katálu baixa o estoque no depósito padrão do Bling. Confira se o Bling está configurado para fazer essa mesma baixa, para evitar lançamentos em duplicidade. Vendas ainda sem baixa impedem aumentos automáticos de estoque nos itens afetados.</p></div>
         <div className="integration-actions"><ActionButton type="submit" busy={busy&&operation==="sync"} disabled={busy} feedback={{busyLabel:"Salvando…",successLabel:"Salvo",confirmed:message==="Sincronização ativada."&&contact===null,errorLabel:"Tentar novamente",failed:operation==="sync"&&failed}}><Check size={16} aria-hidden="true"/>{state.sync?.enabled ? "Salvar configuração" : "Ativar sincronização"}</ActionButton>
         {state.sync?.enabled && <ActionButton variant="secondary" type="button" busy={busy&&operation==="pause"} disabled={busy} feedback={{busyLabel:"Pausando…"}} onClick={() => void saveSync(false)}>Pausar sincronização</ActionButton>}</div>
       </form>
     </section>}
   </>}
   {state?.allowed && state.connection !== "disconnected" && <section className="upgrade-surface integration-panel">
     <h3>Gerenciar conexão</h3>
     <div className="integration-actions">
       {confirmDisconnect ? <><p role="status">A Katálu deixará de consultar produtos e sincronizar dados desta conta do Bling.</p><ActionButton variant="danger" type="button" busy={busy&&operation==="disconnect"} disabled={busy} feedback={{busyLabel:"Desconectando…"}} onClick={() => void action("disconnect")}>Confirmar desconexão</ActionButton><button className="upgrade-secondary" type="button" disabled={busy} onClick={() => setConfirmDisconnect(false)}>Voltar</button></> : <button className="upgrade-secondary" type="button" disabled={busy} onClick={() => setConfirmDisconnect(true)}><Link2Off size={16} aria-hidden="true"/>Desconectar Bling</button>}
     </div>
   </section>}
 </section>;
}
