import { apiError, UserError, userErrorMessage } from "../../lib/user-errors";
import {useCallback,useEffect,useRef,useState,type FormEvent} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {ArrowUp,Plus,MessageSquare,Image as ImageIcon,Sparkles,Wallet,PanelLeft,RefreshCw,Download,CheckCircle2,Clock3,AlertCircle,Package,Tags} from "lucide-react";
import {AnimatedBackground} from "../../ui/vitrina/motion/animated-background";
import {RippleButton} from "../../ui/vitrina/motion/ripple-button";
import {centsBRL,type Mode,type Purpose,type Proposal,type Turn,type WorkspaceState} from "./contracts";
import "./workspace.css";

async function token(db:SupabaseClient){
 const {data,error}=await db.auth.getSession();
 if(error||!data.session)throw new UserError("Entre novamente para usar a IA.");
 return data.session.access_token;
}
async function call(db:SupabaseClient,body:{ op: string; [key: string]: unknown }):Promise<WorkspaceState>{
 const response=await fetch("/api/ai",{method:"POST",headers:{Authorization:"Bearer "+await token(db),"Content-Type":"application/json"},body:JSON.stringify(body)});
 const data=await response.json();
 if(!response.ok)throw apiError(response.status, data?.message, {
   "Acesso não autorizado.": "Confira se sua loja está ativa e se o e-mail da conta foi confirmado.",
   "A Katálu IA ainda não foi ativada.": "A Katálu IA ainda não está disponível para a sua loja.",
   "Existe uma solicitação em processamento ou conciliação.": "Já há uma solicitação em andamento. Aguarde antes de enviar outra.",
   "Limite semanal atingido ou saldo insuficiente.": "Confira seu saldo de créditos e o limite de uso semanal.",
   "Limite temporário de utilização atingido.": "Você atingiu o limite temporário. Aguarde antes de tentar novamente.",
   "A categoria não existe mais. Prepare o cadastro novamente.": "A categoria foi removida. Peça à IA para preparar o cadastro novamente.",
   "Não foi possível cadastrar. Confira os dados ou se o nome já existe.": "Confira os dados e verifique se já existe um cadastro com esse nome.",
   "Mensagem muito longa.": "Encurte a mensagem antes de enviar.",
   "Solicitação em conciliação. Não tente gerar novamente.": "Estamos verificando a solicitação. Aguarde antes de tentar novamente.",
   "Resultado em conciliação. Não envie outra solicitação.": "Estamos verificando o resultado. Aguarde antes de enviar outra solicitação.",
   "Não foi possível concluir. A reserva foi liberada.": "Não foi possível gerar o resultado. Os créditos reservados foram liberados.",
 }, body.op === "confirm" ? "Não foi possível confirmar o cadastro. Confira seus produtos ou categorias antes de tentar novamente."
   : "Não foi possível concluir a solicitação na Katálu IA. Tente novamente.");
 return data as WorkspaceState;
}
function PrivateImage({db,shop,id}:{db:SupabaseClient;shop:string;id:string}){
 const [src,setSrc]=useState(""),[error,setError]=useState(false);
 useEffect(()=>{let active=true,url="";const abort=new AbortController();
 void (async()=>{try{const query=new URLSearchParams({shop,image:id});const response=await fetch("/api/ai?"+query,{headers:{Authorization:"Bearer "+await token(db)},signal:abort.signal});
 if(!response.ok)throw Error();url=URL.createObjectURL(await response.blob());if(active)setSrc(url);else URL.revokeObjectURL(url);
 }catch{if(active)setError(true);}})();
 return()=>{active=false;abort.abort();if(url)URL.revokeObjectURL(url);};
 },[db,shop,id]);
 return error?<p role="alert">Imagem indisponível.</p>:src?<figure className="ai-image"><img src={src} alt="Arte gerada pela inteligência artificial"/><a download={"katalu-"+id+".webp"} href={src}><Download size={16}/> Baixar imagem</a></figure>:<div className="ai-image-placeholder" role="status">Carregando imagem…</div>;
}
function ProposalCard({proposal,applied,busy,onConfirm}:{proposal:Proposal;applied:boolean;busy:boolean;onConfirm:()=>void}){
 const product=proposal.action==="create_product";
 return <section className="ai-proposal" aria-label="Proposta de cadastro">
  <header><span className="ai-proposal-icon">{product?<Package size={21}/>:<Tags size={21}/>}</span><div><small>{product?"Novo produto · oculto para revisão":"Nova categoria"}</small><h3>{proposal.name}</h3></div>{applied&&<CheckCircle2 size={21}/>}</header>
  {product&&<><strong>{centsBRL(proposal.price_cents)}</strong><p>{proposal.description||"Sem descrição"}</p><p>Categoria: {proposal.category||"Sem categoria"}</p><ul>{proposal.variants.map(v=><li key={v.label}><span>{v.label}{Object.entries(v.attributes).map(([key,value])=>" · "+key+": "+value).join("")}</span><span>{v.stock} un. · {v.price_cents===null?"Preço base":centsBRL(v.price_cents)}</span></li>)}</ul></>}
  {applied?<p className="ai-success"><CheckCircle2 size={17}/> Cadastro concluído.</p>:<><p>Confira os dados. Nada será cadastrado sem sua confirmação.</p><RippleButton type="button" disabled={busy} onClick={onConfirm}>{product?"Confirmar cadastro do produto oculto":"Confirmar criação da categoria"}</RippleButton></>}
 </section>;
}
export function AIWorkspace({db,shop,onApplied}:{db:SupabaseClient;shop:string;onApplied:()=>void|Promise<void>}){
 const [data,setData]=useState<WorkspaceState>(),[loading,setLoading]=useState(true),[error,setError]=useState("");
 const [mode,setMode]=useState<Mode>("assistant"),[purpose,setPurpose]=useState<Purpose>("banner");
 const [conversation,setConversation]=useState<string>(()=>crypto.randomUUID());
 const [prompt,setPrompt]=useState(""),[busy,setBusy]=useState(false),[historyOpen,setHistoryOpen]=useState(false),[gallery,setGallery]=useState(false);
 const [pending,setPending]=useState<string>();
 const live=useRef<HTMLDivElement>(null),running=useRef(false);
 const refresh=useCallback(async()=>{try{setData(await call(db,{op:"state",shop}));setError("");}catch(e){setError(userErrorMessage(e, "Não foi possível consultar a Katálu IA. Tente novamente."));}finally{setLoading(false);}},[db,shop]);
 useEffect(()=>{void refresh();},[refresh]);
 const turns=data?.turns??[];
 const visible=turns.filter(t=>t.conversation_id===conversation);
 const reserved=turns.some(t=>t.state==="reserved");
 useEffect(()=>{live.current?.scrollTo({top:live.current.scrollHeight,behavior:"auto"});},[data,conversation,pending,gallery]);
 function newConversation(next:Mode=mode){setMode(next);setConversation(crypto.randomUUID());setPrompt("");setGallery(false);setHistoryOpen(false);setError("");}
 const conversations=Array.from(new Map(turns.map(t=>[t.conversation_id,t])).values()).reverse();
 async function send(event:FormEvent){
  event.preventDefault();
  const value=prompt.trim();if(!value||running.current||!data?.enabled||reserved)return;
  running.current=true;setBusy(true);setPending(value);setError("");
  try{const result=await call(db,{op:"send",shop,id:crypto.randomUUID(),conversation,mode,purpose:mode==="assistant"?"chat":purpose,prompt:value});setData(result);setPrompt("");}
  catch(e){await refresh();setError(userErrorMessage(e, "Não foi possível enviar a mensagem. Tente novamente."));}
  finally{setPending(undefined);running.current=false;setBusy(false);}
 }
 async function confirm(turn:Turn){
  if(running.current||!data?.enabled||reserved)return;
  running.current=true;setBusy(true);setError("");
  try{setData(await call(db,{op:"confirm",shop,id:turn.id}));await onApplied();}
  catch(e){setError(userErrorMessage(e, "Não foi possível concluir o cadastro. Confira os dados e tente novamente."));}
  finally{running.current=false;setBusy(false);}
 }
 return <section className="ai-workspace" aria-label="Katálu IA">
  <aside className="ai-history" data-open={historyOpen} aria-label="Histórico de conversas">
   <div className="ai-history-top"><span className="ai-mark"><Sparkles size={22}/></span><strong>Katálu IA</strong><button className="ai-mobile-close" type="button" onClick={()=>setHistoryOpen(false)} aria-label="Fechar histórico">×</button></div>
   <RippleButton className="ai-new" type="button" disabled={busy} onClick={()=>newConversation()}><Plus size={17}/> Nova conversa</RippleButton>
   <div className="ai-history-list"><small>CONVERSAS RECENTES</small>{conversations.length?conversations.map(t=><button type="button" disabled={busy} key={t.conversation_id} aria-current={!gallery&&conversation===t.conversation_id?"page":undefined} onClick={()=>{setMode(t.mode);setConversation(t.conversation_id);setGallery(false);setHistoryOpen(false);setPrompt("");setError("");}}>{t.mode==="studio"?<ImageIcon size={16}/>:<MessageSquare size={16}/>}<span>{t.prompt}</span></button>):<p>Nenhuma conversa ainda.</p>}</div>
   <button type="button" className="ai-gallery-link" disabled={busy} aria-pressed={gallery} onClick={()=>{setGallery(true);setHistoryOpen(false);}}><ImageIcon size={18}/> Minha galeria</button>
   <div className="ai-private">Histórico exclusivo da sua loja.</div>
  </aside>
  <div className="ai-main">
   <header className="ai-top"><button type="button" className="ai-history-toggle" aria-label="Abrir histórico de conversas" aria-expanded={historyOpen} onClick={()=>setHistoryOpen(!historyOpen)}><PanelLeft size={20}/></button>
    <div className="ai-modes vitrina-segments" role="group" aria-label="Modo da IA"><AnimatedBackground activeId={mode}>{([{id:"assistant",label:"Assistente da loja",icon:MessageSquare},{id:"studio",label:"Estúdio de imagens",icon:ImageIcon}] as const).map(({id,label,icon:Icon})=><button type="button" key={id} data-id={id} aria-pressed={!gallery&&mode===id} disabled={busy} onClick={()=>{if(mode!==id||gallery)newConversation(id);}}><Icon size={17}/>{label}</button>)}</AnimatedBackground></div>
    <div className="ai-balance"><Wallet size={19}/><div><small>Saldo de IA</small><strong>{data?centsBRL(data.balance_cents):"—"}</strong></div><button type="button" className="ai-refresh" aria-label="Atualizar saldo e histórico" disabled={busy||loading} onClick={()=>void refresh()}><RefreshCw size={16}/></button></div>
   </header>
   <div className="ai-quota"><span>{data?data.images_left:"—"} imagens da semana</span><span>{data?data.text_left:"—"} mensagens gratuitas</span><span>Renova na segunda-feira</span></div>
   {!loading&&data&&!data.enabled&&<div className="ai-notice"><AlertCircle size={18}/> A IA está em preparação. A geração e as recargas ainda não foram ativadas.</div>}
   {reserved&&<div className="ai-notice" role="status"><Clock3 size={18}/> Existe uma solicitação em processamento ou conciliação. Atualize o histórico antes de continuar.</div>}
   {error&&<div className="ai-error" role="alert">{error} <button type="button" disabled={busy} onClick={()=>void refresh()}>Atualizar</button></div>}
   <div className="ai-stream" ref={live} aria-busy={loading||busy} aria-label={gallery?"Galeria de imagens":"Conversa"}>
    {loading?<div className="ai-welcome" role="status">Carregando seu espaço de IA…</div>:gallery?<div className="ai-gallery"><h2>Minhas imagens</h2><p>Artes geradas para a sua loja.</p><div>{turns.filter(t=>t.has_image).map(t=><article key={t.id}><PrivateImage db={db} shop={shop} id={t.id}/><p>{t.prompt}</p></article>)}</div>{!turns.some(t=>t.has_image)&&<p>As imagens geradas aparecerão aqui.</p>}</div>:<>
     {!visible.length&&!pending&&<div className="ai-welcome"><span className="ai-welcome-mark"><Sparkles size={33}/></span><h2>{mode==="assistant"?"O que vamos fazer na sua loja hoje?":"Vamos criar algo para sua vitrine?"}</h2><p>{mode==="assistant"?"Peça para preparar um produto ou categoria. Você aprova antes de cadastrar.":"Descreva uma arte para seu banner, categoria ou produto."}</p><div className="ai-suggestions">{(mode==="assistant"?["Cadastre uma camiseta por R$ 79,90","Crie a categoria Lançamentos"]:["Crie um banner de lançamento","Crie uma imagem para minha categoria"]).map(value=><button key={value} type="button" disabled={!data?.enabled||busy} onClick={()=>setPrompt(value)}>{value}</button>)}</div></div>}
     {visible.map(t=><article key={t.id} className="ai-turn"><div className="ai-user">{t.prompt}</div><div className="ai-assistant"><span className="ai-avatar"><Sparkles size={18}/></span><div className="ai-reply">{t.state==="complete"?<><p>{t.reply}</p>{t.has_image&&<PrivateImage db={db} shop={shop} id={t.id}/>}{t.proposal&&<ProposalCard proposal={t.proposal} applied={!!t.applied_at} busy={busy||reserved||!data?.enabled} onConfirm={()=>void confirm(t)}/>}</>:<p>{t.state==="failed"?"Não foi possível concluir esta solicitação.":"Solicitação em processamento ou conciliação."}</p>}</div></div></article>)}
     {pending&&<div className="ai-turn"><div className="ai-user">{pending}</div><p className="ai-thinking" role="status"><Sparkles size={17}/> {mode==="studio"?"Criando sua imagem…":"Preparando resposta…"}</p></div>}
    </>}
   </div>
   {!gallery&&<form className="ai-composer" onSubmit={send}>
    {mode==="studio"&&<div className="ai-purpose" role="group" aria-label="Tipo de imagem">{([{id:"banner",label:"Banner 8:3"},{id:"category",label:"Categoria 1:1"},{id:"product",label:"Produto 1:1"}] as const).map(p=><button key={p.id} type="button" aria-pressed={purpose===p.id} disabled={busy} onClick={()=>setPurpose(p.id)}>{p.label}</button>)}</div>}
    <label className="sr-only" htmlFor="ai-prompt">Mensagem para a Katálu IA</label><textarea id="ai-prompt" value={prompt} onChange={e=>setPrompt(e.target.value)} placeholder={mode==="assistant"?"Descreva a tarefa que deseja realizar…":"Descreva a imagem que deseja criar…"} rows={2} maxLength={3000} disabled={!data?.enabled||busy||reserved} onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();e.currentTarget.form?.requestSubmit();}}}/>
    <div className="ai-composer-footer"><small>{mode==="assistant"?"Confira os dados antes de confirmar.":"A imagem é salva na sua galeria privada."}</small><RippleButton type="submit" aria-label="Enviar mensagem" disabled={!data?.enabled||busy||reserved||!prompt.trim()}><ArrowUp size={21}/></RippleButton></div>
   </form>}
   <footer className="ai-footer">A IA pode cometer erros. Revise os dados e as artes. Não compartilhe senhas ou dados sensíveis. Recargas Pix serão liberadas após homologação.</footer>
  </div>
 </section>;
}
