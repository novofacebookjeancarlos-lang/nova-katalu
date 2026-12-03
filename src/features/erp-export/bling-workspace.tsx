import {useCallback,useEffect,useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import type {BlingReturn} from "./bling-return";
import {aiToken} from "../merchant-ai/client";
const callbackErrors = {
 error:"A autorização do Bling não foi concluída. Você pode tentar conectar novamente.",
 credentials:"O Bling recusou as credenciais do aplicativo. Entre em contato com o suporte da Katálu.",
 oauth_rejected:"O Bling não confirmou a troca da autorização. Tente conectar novamente.",
 storage_error:"O Bling respondeu, mas a Katálu não conseguiu salvar a conexão. Entre em contato com o suporte.",
} as const;
type Item={id:string;name:string;sku:string;priceCents:number;eligible:boolean};
type Preview={preview:string;items:Item[];page:number;hasMore:boolean};
export function BlingWorkspace({db,callbackResult}:{db:SupabaseClient;callbackResult?:BlingReturn}){
 const [state,setState]=useState<{allowed:boolean;connection:string}|null>(null),[preview,setPreview]=useState<Preview|null>(null),[selected,setSelected]=useState<string[]>([]),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const callbackError=callbackResult&&callbackResult in callbackErrors?callbackErrors[callbackResult as keyof typeof callbackErrors]:null;
 const call=useCallback(async<T,>(body?:object)=>{
  const response=await fetch("/api/billing/account?bling=1",{method:body?"POST":"GET",headers:{Authorization:"Bearer "+await aiToken(db),"Content-Type":"application/json"},...(body?{body:JSON.stringify(body)}:{})});
  const data=await response.json();if(!response.ok)throw Error(data.message||"Bling indisponível.");return data as T;
 },[db]);
 const [loading,setLoading]=useState(true);
 const reload=useCallback(async()=>{try{setState(await call<{allowed:boolean;connection:string}>());}catch(e){setMessage(e instanceof Error?e.message:"Consulta indisponível.");}finally{setLoading(false);}},[call]);
 useEffect(()=>{void reload();},[reload]);
 async function action(op:"connect"|"disconnect"|"preview"|"import",page=1){
  if(busy)return;setBusy(true);setMessage("");
  try{
   if(op==="connect"){const r=await call<{url:string}>({op,confirm:true});window.location.assign(r.url);return;}
   if(op==="disconnect"){await call({op,confirm:true});setPreview(null);setSelected([]);await reload();setMessage("Credenciais locais removidas. Revogue também o aplicativo na Central de Extensões do Bling.");}
   if(op==="preview"){setPreview(await call<Preview>({op,page}));setSelected([]);}
   if(op==="import"&&preview){const r=await call<{results:{status:string}[]}>({op,preview:preview.preview,products:selected});
    const count=r.results.filter(x=>x.status==="imported_draft").length;
    setMessage(count+" produtos criados como rascunho. "+(r.results.length-count)+" já vinculados ou com SKU a revisar.");setSelected([]);}
  }catch(e){setMessage(e instanceof Error?e.message:"Operação indisponível.");}finally{setBusy(false);}
 }
 return <section className="card"><h3>Bling</h3><p>Conecte uma conta autorizada e consulte produtos. Neste piloto, somente produtos simples ativos com SKU são importados, como rascunhos sem estoque. A Katálu não envia vendas nem altera estoque do Bling até a homologação da escrita. A importação e o envio automático exigirão uma conta de teste.</p>
 {message&&<p role="status">{message}</p>}
 {!message&&callbackResult==="connected"&&state?.allowed&&state.connection==="connected"&&<p role="status">Conta Bling conectada. Consulte os produtos para iniciar a importação.</p>}
 {!message&&callbackError&&state?.connection!=="connected"&&<p role="alert">{callbackError}</p>}
 {!message&&callbackResult==="unavailable"&&<p role="status">A integração estava indisponível ao voltar do Bling.</p>}
 {loading?<p role="status">Consultando a conexão com o Bling…</p>:!state?<button type="button" className="kat-outline" onClick={()=>{setLoading(true);setMessage("");void reload();}}>Consultar novamente</button>:!state.allowed?<p>Conector ainda indisponível neste ambiente.</p>:<>
 <p>Conexão: {state.connection==="connected"?"Ativa":state.connection==="reconnect"?"Precisa reconectar":state.connection==="connecting"?"Autorização em andamento":"Não conectada"}</p>
 {state.connection!=="connected"&&<button className="button" type="button" disabled={busy} onClick={()=>void action("connect")}>Autorizar conta Bling</button>}
 {state.connection!=="disconnected"&&<button className="kat-outline" type="button" disabled={busy} onClick={()=>void action("disconnect")}>Desconectar</button>}
 {state.connection==="connected"&&<button className="button" type="button" disabled={busy} onClick={()=>void action("preview")}>Consultar produtos</button>}
 {preview&&<><p>Selecione até 20 produtos. Não há atualização automática de produtos já existentes.</p>
 {preview.items.map(p=><label key={p.id} style={{display:"flex",alignItems:"center",gap:8}}><input style={{width:16}} type="checkbox" checked={selected.includes(p.id)} disabled={busy||!p.eligible||!selected.includes(p.id)&&selected.length>=20} onChange={e=>setSelected(old=>e.target.checked?[...old,p.id]:old.filter(x=>x!==p.id))}/>{p.name} · {p.sku||"Sem SKU"} · {(p.priceCents/100).toLocaleString("pt-BR",{style:"currency",currency:"BRL"})}{!p.eligible?" · Não elegível":""}</label>)}
 <div className="row"><button className="kat-outline" type="button" disabled={busy||preview.page===1} onClick={()=>void action("preview",preview.page-1)}>Anterior</button><button className="kat-outline" type="button" disabled={busy||!preview.hasMore} onClick={()=>void action("preview",preview.page+1)}>Próxima</button><button className="button" type="button" disabled={busy||!selected.length} onClick={()=>void action("import")}>Importar selecionados</button></div></>}
 </>}
 </section>;
}
