import {useCallback,useEffect,useState,useRef} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {ImagePlus,FileText,CheckCircle,RefreshCw} from "lucide-react";
import {formatCredits} from "../merchant-ai/contracts";
import {aiToken} from "../merchant-ai/client";
import {UiIsland,Card,Button,Input,Textarea,Choice,InlineNotice,Field} from "../../ui";
type Kind="photo"|"description";
type Product={id:string;name:string;photoEligible:boolean};
type Item={id:string;productId:string;name:string;state:string;originalText:string|null;resultText:string|null;expiresAt:string|null;used:number;reserved:number};
type Batch={id:string;kind:Kind;prompt:string;items:Item[];created_at:string};
type State={allowed:boolean;products:Product[];batches:Batch[]};
type Quote={capEach:number;total:number;free:number;balance:number;affordable:boolean;version:string};
const labels:Record<string,string>={queued:"Na fila",running:"Processando",review:"Aguardando aprovação",failed:"Falhou — reserva liberada",uncertain:"Em conciliação",applied:"Aplicado",discarded:"Descartado",expired:"Prévia expirada"};
function PhotoPreview({db,id}:{db:SupabaseClient;id:string}){
 const [url,setUrl]=useState("");const [failed,setFailed]=useState(false);
 useEffect(()=>{const abort=new AbortController();let objectUrl="";
  void (async()=>{try{const token=await aiToken(db);
   const response=await fetch("/api/ai?bulk=1&item="+encodeURIComponent(id),{headers:{Authorization:"Bearer "+token},signal:abort.signal});
   if(!response.ok)throw Error();const blob=await response.blob();
   if(abort.signal.aborted)return;objectUrl=URL.createObjectURL(blob);setUrl(objectUrl);
  }catch{if(!abort.signal.aborted)setFailed(true);}})();
  return()=>{abort.abort();if(objectUrl)URL.revokeObjectURL(objectUrl);};
 },[db,id]);
 return url?<img className="pt-feature-image" src={url} alt="Prévia gerada para revisão"/>:<p role="status">{failed?"Prévia indisponível. Atualize a fila.":"Carregando prévia…"}</p>;
}
export function BulkWorkspace({db}:{db:SupabaseClient}){
 const [state,setState]=useState<State|null>(null),[kind,setKind]=useState<Kind>("photo"),[selected,setSelected]=useState<string[]>([]);
 const [search,setSearch]=useState(""),[prompt,setPrompt]=useState(""),[quote,setQuote]=useState<Quote|null>(null);
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(""),[failed,setFailed]=useState(false);
 const reservation=useRef<string|null>(null);
 const call=useCallback(async<T,>(body:object):Promise<T>=>{
  const response=await fetch("/api/ai?bulk=1",{method:"POST",headers:{Authorization:"Bearer "+await aiToken(db),"Content-Type":"application/json"},body:JSON.stringify(body)});
  const payload=await response.json();if(!response.ok)throw Error(payload.message||"Operação indisponível.");return payload as T;
 },[db]);
 const reload=useCallback(async()=>{try{setState(await call<State>({op:"state"}));}catch{setFailed(true);setMessage("Não foi possível consultar os lotes.");}},[call]);
 useEffect(()=>{void reload();},[reload]);
 useEffect(()=>{if(!state?.batches.some(b=>b.items.some(i=>["queued","running"].includes(i.state))))return;
  const timer=window.setInterval(()=>{void reload();},7000);return()=>window.clearInterval(timer);
 },[state,reload]);
 const action=async(body:object)=>{if(busy)return;setBusy(true);setFailed(false);setMessage("");
  try{setState(await call<State>(body));if("op" in body&&body.op==="reserve"){setSelected([]);setQuote(null);reservation.current=null;setPrompt("");setMessage("Lote reservado. Acompanhe a fila abaixo.");}}
  catch(e){setFailed(true);setMessage(e instanceof Error?e.message:"Operação indisponível.");await reload();}
  finally{setBusy(false);}
 };
 async function budget(){if(busy||!selected.length)return;setBusy(true);setQuote(null);setFailed(false);setMessage("");
  try{const result=await call<Quote>({op:"quote",kind,products:selected});setQuote(result);reservation.current=crypto.randomUUID();}
  catch(e){setFailed(true);setMessage(e instanceof Error?e.message:"Orçamento indisponível.");}
  finally{setBusy(false);}
 }
 const pending=state?.batches.some(b=>b.items.some(i=>["queued","running","uncertain"].includes(i.state)));
 const products=(state?.products??[]).filter(p=>p.name.toLocaleLowerCase("pt-BR").includes(search.toLocaleLowerCase("pt-BR")));
 return <UiIsland><Card title="Produção em lote" description="Selecione até cinco produtos. Revise cada resultado antes de aplicar.">
  {message&&<InlineNotice tone={failed?"danger":"info"}>{message}</InlineNotice>}
  {!state?<Button onClick={()=>void reload()}>Carregar lotes</Button>:<>
   {state.allowed&&!pending&&<>
    <fieldset className="pt-form-fieldset"><legend>O que deseja melhorar?</legend><div className="pt-form-grid">
     <Button type="button" variant={kind==="photo"?"primary":"secondary"} aria-pressed={kind==="photo"} disabled={busy||!!quote} onClick={()=>{setKind("photo");setSelected([]);}}><ImagePlus size={18}/> Fotos de produtos</Button>
     <Button type="button" variant={kind==="description"?"primary":"secondary"} aria-pressed={kind==="description"} disabled={busy||!!quote} onClick={()=>{setKind("description");setSelected([]);}}><FileText size={18}/> Descrições</Button>
    </div></fieldset>
    <Field label="Buscar produtos"><Input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Nome do produto"/></Field>
    <p>{selected.length} de 5 selecionados</p>
    <div className="pt-feature-scroll-list">{products.length?products.map(p=><Choice key={p.id} checked={selected.includes(p.id)} disabled={busy||!!quote||(kind==="photo"&&!p.photoEligible)||(!selected.includes(p.id)&&selected.length>=5)} onChange={e=>setSelected(old=>e.target.checked?[...old,p.id]:old.filter(id=>id!==p.id))} label={<><strong>{p.name}</strong>{kind==="photo"&&!p.photoEligible&&<small className="ui-muted">Sem foto compatível ou limite atingido</small>}</>}/>):<p>Nenhum produto encontrado.</p>}</div>
    <Field label="Orientação para a IA"><Textarea maxLength={500} rows={3} value={prompt} disabled={busy||!!quote} onChange={e=>setPrompt(e.target.value)} placeholder={kind==="photo"?"Ex.: fundo branco, luz de estúdio, preservar o produto.":"Ex.: descrição objetiva e comercial, sem inventar características."}/></Field>
    {!quote?<Button type="button" variant="primary" disabled={busy||!selected.length||!prompt.trim()} onClick={()=>void budget()}>Calcular orçamento</Button>:<div className="pt-feature-panel">
     <h3>Confirme o orçamento</h3><p>Reserva máxima: <strong>{formatCredits(quote.total)}</strong> para {selected.length} produtos.</p>
     <p>O consumo real será calculado por tarefa. A diferença da reserva será devolvida. Descartar um resultado gerado não reembolsa o consumo.</p>
     {!quote.affordable&&<p role="alert">Saldo insuficiente para o lote inteiro.</p>}
     <div className="pt-workspace-actions"><Button type="button" variant="primary" disabled={busy||!quote.affordable} onClick={()=>void action({op:"reserve",batch:reservation.current,kind,products:selected,prompt,capEach:quote.capEach,version:quote.version})}>Confirmar e reservar créditos</Button>
     <Button type="button" disabled={busy} onClick={()=>{setQuote(null);reservation.current=null;}}>Editar seleção</Button></div>
    </div>}
   </>}
   {!state.allowed&&<p>Seu acesso à produção em lote está desabilitado. O histórico permanece disponível.</p>}
   <div className="pt-stack"><div className="pt-workspace-actions"><h3>Meus lotes</h3><Button type="button" disabled={busy} onClick={()=>void reload()}><RefreshCw size={16}/> Atualizar</Button></div>
   {!state.batches.length&&<p>Nenhum lote criado.</p>}
   {state.batches.map(batch=><section key={batch.id} className="pt-feature-panel">
    <header><h4>{batch.kind==="photo"?"Fotos":"Descrições"} · {batch.items.length} produtos</h4><p>{new Date(batch.created_at).toLocaleString("pt-BR")} · {formatCredits(batch.items.reduce((s,i)=>s+i.used,0))} consumidos</p><p>{batch.prompt}</p></header>
    {batch.items.map(item=><article key={item.id} className="pt-feature-panel"><h5>{item.name}</h5><p role="status">{labels[item.state]??item.state}{item.reserved>0?" · "+formatCredits(item.reserved)+" reservados":""}</p>
     {item.state==="review"&&state.allowed&&<>
      {batch.kind==="photo"?<PhotoPreview db={db} id={item.id}/>:<div className="pt-feature-comparison"><div><strong>Original</strong><p>{item.originalText||"Sem descrição"}</p></div><div><strong>Proposta</strong><p>{item.resultText}</p></div></div>}
      <p>Prévia válida até {item.expiresAt?new Date(item.expiresAt).toLocaleTimeString("pt-BR"):"—"}.</p>
      <div className="pt-workspace-actions"><Button type="button" variant="primary" disabled={busy} onClick={()=>void action({op:"apply",item:item.id})}><CheckCircle size={16}/> Aprovar e aplicar</Button><Button type="button" disabled={busy} onClick={()=>void action({op:"discard",batch:batch.id,item:item.id})}>Descartar</Button></div>
     </>}
    </article>)}
    <div className="pt-workspace-actions">{state.allowed&&batch.items.some(i=>i.state==="queued")&&!batch.items.some(i=>["running","uncertain"].includes(i.state))&&<Button type="button" variant="primary" disabled={busy} onClick={()=>void action({op:"process",batch:batch.id})}>{busy?"Processando…":"Processar próximo produto"}</Button>}
     {batch.items.some(i=>["queued","review"].includes(i.state))&&<Button type="button" disabled={busy} onClick={()=>void action({op:"discard",batch:batch.id})}>Cancelar pendentes e descartar prévias</Button>}</div>
    {batch.items.some(i=>i.state==="uncertain")&&<p role="alert">Há uma tarefa em conciliação. Não será enviada novamente à IA.</p>}
   </section>)}</div>
  </>}
 </Card></UiIsland>;
}
