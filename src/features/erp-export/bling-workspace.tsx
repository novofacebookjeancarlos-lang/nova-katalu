import { useActionNotification,ActionFeedback } from "../../ui/vitrina/action-feedback";
import {useCallback,useEffect,useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import type {BlingReturn} from "./bling-return";
import {aiToken} from "../merchant-ai/client";
const callbackErrors = {
 error:"A autorização do Bling não foi concluída. Você pode tentar conectar novamente.",
 credentials:"O Bling recusou as credenciais do aplicativo. Entre em contato com o suporte da Katálu.",
 rate_limited:"O Bling limitou as autorizações por alguns instantes. Aguarde um minuto antes de tentar novamente.",
 oauth_rejected:"O Bling não confirmou a troca da autorização. Tente conectar novamente.",
 storage_error:"O Bling respondeu, mas a Katálu não conseguiu salvar a conexão. Entre em contato com o suporte.",
} as const;
type Item={id:string;name:string;sku:string;priceCents:number;eligible:boolean};
type ConnectionState={
 allowed:boolean;connection:string;syncAvailable?:boolean;ordersToReview?:number;
 sync?:{enabled:boolean;contact:string|null;lastSuccess:string|null;lastError:string|null}|null;
};
type Preview={preview:string;items:Item[];page:number;hasMore:boolean};
export function BlingWorkspace({db,callbackResult}:{db:SupabaseClient;callbackResult?:BlingReturn}){
 const toast=useActionNotification();
 const [state,setState]=useState<ConnectionState|null>(null),[preview,setPreview]=useState<Preview|null>(null),[selected,setSelected]=useState<string[]>([]),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const callbackError=callbackResult&&callbackResult in callbackErrors?callbackErrors[callbackResult as keyof typeof callbackErrors]:null;
 const call=useCallback(async<T,>(body?:object)=>{
  const response=await fetch("/api/billing/account?bling=1",{method:body?"POST":"GET",headers:{Authorization:"Bearer "+await aiToken(db),"Content-Type":"application/json"},...(body?{body:JSON.stringify(body)}:{})});
  const data=await response.json();if(!response.ok)throw Error(data.message||"Bling indisponível.");return data as T;
 },[db]);
 const [loading,setLoading]=useState(true);
 const [contact,setContact]=useState<string|null>(null);
 const reload=useCallback(async()=>{try{setState(await call<ConnectionState>());}catch(e){setMessage(e instanceof Error?e.message:"Consulta indisponível.");}finally{setLoading(false);}},[call]);
 useEffect(()=>{void reload();},[reload]);
 async function action(op:"connect"|"disconnect"|"preview"|"import"|"link",page=1){
  if(busy)return;setBusy(true);setMessage("");
  try{
   if(op==="connect"){const r=await call<{url:string}>({op,confirm:true});window.location.assign(r.url);return;}
   if(op==="disconnect"){await call({op,confirm:true});setPreview(null);setSelected([]);await reload();setMessage("Credenciais locais removidas. Revogue também o aplicativo na Central de Extensões do Bling.");toast("success","Credenciais locais removidas. Revogue também o aplicativo no Bling.");}
   if(op==="preview"){setPreview(await call<Preview>({op,page}));setSelected([]);}
   if(op==="link"&&preview){
    const r=await call<{linked:number}>({op,preview:preview.preview,products:selected});
    setMessage(r.linked+" produto(s) com SKU único vinculados.");toast("info",r.linked+" produto(s) com SKU único vinculados.");setSelected([]);
   }
   if(op==="import"&&preview){const r=await call<{results:{status:string}[]}>({op,preview:preview.preview,products:selected});
    const count=r.results.filter(x=>x.status==="imported_draft").length;
    setMessage(count+" produtos criados como rascunho. "+(r.results.length-count)+" já vinculados ou com SKU a revisar.");toast("info",count+" produtos criados como rascunho. "+(r.results.length-count)+" já vinculados ou com SKU a revisar.");setSelected([]);}
  }catch(e){const msg=e instanceof Error?e.message:"Operação indisponível. Tente novamente.";setMessage(msg);toast("error",msg);}finally{setBusy(false);}
 }
 async function saveSync(enabled:boolean){
  if(busy)return;setBusy(true);setMessage("");
  try {
   await call({op:"sync-settings",enabled,contact:(contact??state?.sync?.contact??"").trim()||null});
   setContact(null);await reload();setMessage(enabled?"Sincronização ativada.":"Sincronização pausada.");toast("success",enabled?"Sincronização ativada.":"Sincronização pausada.");
  }catch(e){const msg=e instanceof Error?e.message:"Não foi possível salvar. Tente novamente.";setMessage(msg);toast("error",msg);}finally{setBusy(false);}
 }
 return <section className="card"><h3>Bling</h3><p>Importe produtos simples ativos com SKU como rascunhos.</p>
 {message&&<p role="status">{message}</p>}
 {!message&&callbackResult==="connected"&&state?.allowed&&state.connection==="connected"&&<p role="status">Conta Bling conectada. Consulte os produtos para iniciar a importação.</p>}
 {!message&&callbackError&&state?.connection!=="connected"&&<ActionFeedback kind="error" message={callbackError}/>}
 {!message&&callbackResult==="unavailable"&&<p role="status">A integração estava indisponível ao voltar do Bling.</p>}
 {loading?<p role="status">Consultando a conexão com o Bling…</p>:!state?<button type="button" className="kat-outline" onClick={()=>{setLoading(true);setMessage("");void reload();}}>Consultar novamente</button>:!state.allowed?<p>Conector ainda indisponível neste ambiente.</p>:<>
 <p>Conexão: {state.connection==="connected"?"Ativa":state.connection==="reconnect"?"Precisa reconectar":state.connection==="connecting"?"Autorização em andamento":"Não conectada"}</p>
 {state.connection!=="connected"&&<button className="button" type="button" disabled={busy} onClick={()=>void action("connect")}>Autorizar conta Bling</button>}
 {state.connection!=="disconnected"&&<button className="kat-outline" type="button" disabled={busy} onClick={()=>void action("disconnect")}>Desconectar</button>}
 {state.connection==="connected"&&<button className="button" type="button" disabled={busy} onClick={()=>void action("preview")}>Consultar produtos</button>}
 {state.connection==="connected"&&state.syncAvailable&&<form onSubmit={e=>{e.preventDefault();void saveSync(true);}}>
 <h4>Sincronização automática</h4>
 <p>{state.sync?.enabled?"Ativa":"Pausada"}. A Katálu consulta preço, situação e estoque dos produtos vinculados em lotes.</p>
 {state.sync?.lastSuccess&&<p>Última consulta concluída em {new Date(state.sync.lastSuccess).toLocaleString("pt-BR")}.</p>}
 {state.sync?.lastError&&<p role="status">A última consulta falhou. Confira a permissão de Estoque no Bling.</p>}
 {!!state.ordersToReview&&<p role="status">{state.ordersToReview} pedido(s) precisam de conferência no Bling pelo ID da Katálu.</p>}
 <label>ID do contato no Bling para receber os pedidos <input type="text" inputMode="numeric" pattern="[1-9][0-9]{0,14}" maxLength={15} value={contact??state.sync?.contact??""} onChange={e=>setContact(e.target.value)} /></label>
 <p>Deixe o contato vazio para sincronizar apenas produtos. Vendas ainda não baixadas no Bling bloqueiam aumentos automáticos de estoque nos itens afetados. Para enviar pedidos, use um contato dedicado. A Katálu lança o estoque do pedido no depósito padrão do Bling. Confira se o Bling não está configurado para lançar a mesma baixa automaticamente.</p>
 <button className="button" type="submit" disabled={busy}>{state.sync?.enabled?"Salvar configuração":"Ativar sincronização"}</button>
 {state.sync?.enabled&&<button className="kat-outline" type="button" disabled={busy} onClick={()=>void saveSync(false)}>Pausar</button>}
 </form>}
 {preview&&<><p>Selecione até 20 produtos para vincular ao Bling.</p>
 {preview.items.map(p=><label key={p.id} style={{display:"flex",alignItems:"center",gap:8}}><input style={{width:16}} type="checkbox" checked={selected.includes(p.id)} disabled={busy||!p.eligible||!selected.includes(p.id)&&selected.length>=20} onChange={e=>setSelected(old=>e.target.checked?[...old,p.id]:old.filter(x=>x!==p.id))}/>{p.name} · {p.sku||"Sem SKU"} · {(p.priceCents/100).toLocaleString("pt-BR",{style:"currency",currency:"BRL"})}{!p.eligible?" · Não elegível":""}</label>)}
 <div className="row"><button className="kat-outline" type="button" disabled={busy||preview.page===1} onClick={()=>void action("preview",preview.page-1)}>Anterior</button><button className="kat-outline" type="button" disabled={busy||!preview.hasMore} onClick={()=>void action("preview",preview.page+1)}>Próxima</button><button className="button" type="button" disabled={busy||!selected.length} onClick={()=>void action("import")}>Importar selecionados</button>{state.syncAvailable&&<button className="kat-outline" type="button" disabled={busy||!selected.length} onClick={()=>void action("link")}>Vincular ao SKU existente</button>}</div></>}
 </>}
 </section>;
}
