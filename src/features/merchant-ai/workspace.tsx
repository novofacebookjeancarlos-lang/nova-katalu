import { useActionNotification,ActionFeedback } from "../../ui/vitrina/action-feedback";
import { ProductThumbnail } from "../../ui/vitrina/product-thumbnail";
import { productPhoto } from "../../lib/product-photo";
import type { Product } from "../../lib/catalog";
import * as Dialog from "@radix-ui/react-dialog";
import {storefrontBanner} from "../storefront/config/banners";
import {CreditStatement} from "./credit-statement";
import {ImageApplication} from "./image-application";
import {userErrorMessage} from "../../lib/user-errors";
import {useCallback,useEffect,useRef,useState,type FormEvent} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {ArrowUp,Plus,MessageSquare,Image as ImageIcon,Sparkles,PanelLeft,RefreshCw,Download,CheckCircle2,Clock3,AlertCircle,Package,Tags,Paperclip,X} from "lucide-react";
import {AnimatedBackground} from "../../ui/vitrina/motion/animated-background";
import {RippleButton} from "../../ui/vitrina/motion/ripple-button";
import {centsBRL,formatCredits,type Mode,type Purpose,type Proposal,type Turn,type WorkspaceState,type HistoryPage,type StudioBrief} from "./contracts";
import {studioIntent,studioMessages} from "./studio-rules";
import "./workspace.css";

import {aiToken as token,aiRequest} from "./client";
import {TopupDialog} from "./topup-dialog";
const call=(db:SupabaseClient,body:object)=>aiRequest<WorkspaceState>(db,body);
function PrivateImage({db,shop,id,revealOnLoad=false}:{db:SupabaseClient;shop:string;id:string;revealOnLoad?:boolean}){
 const [src,setSrc]=useState(""),[error,setError]=useState(false);
 const trigger=useRef<HTMLButtonElement>(null);
 useEffect(()=>{let active=true,url="";const abort=new AbortController();
 void (async()=>{try{const query=new URLSearchParams({shop,image:id});const response=await fetch("/api/ai?"+query,{headers:{Authorization:"Bearer "+await token(db)},signal:abort.signal});
 if(!response.ok)throw Error();url=URL.createObjectURL(await response.blob());if(active)setSrc(url);else URL.revokeObjectURL(url);
 }catch{if(active)setError(true);}})();
 return()=>{active=false;abort.abort();if(url)URL.revokeObjectURL(url);};
 },[db,shop,id]);
 if(error)return <p role="alert">Imagem indisponível.</p>;
 if(!src)return <div className="ai-image-placeholder" role="status">Carregando imagem…</div>;
 const filename="katalu-"+id+".webp";
 const alt="Arte gerada pela inteligência artificial";
 return <figure className="ai-image">
  <Dialog.Root>
   <Dialog.Trigger ref={trigger} className="ai-image-trigger" aria-label="Ampliar imagem gerada">
    <img src={src} alt={alt} onError={()=>setError(true)} onLoad={event=>{
     if(!revealOnLoad)return;
     const image=event.currentTarget;
     const stream=image.closest(".ai-stream");
     if(!stream)return;
     const viewport=stream.getBoundingClientRect();
     const bounds=image.getBoundingClientRect();
     if(bounds.top>=viewport.top && bounds.top<viewport.bottom && bounds.bottom>viewport.bottom){
      stream.scrollTop+=bounds.bottom-viewport.bottom;
     }
    }}/>
   </Dialog.Trigger>
   <Dialog.Portal>
    <Dialog.Overlay className="ai-image-overlay"/>
    <Dialog.Content className="ai-image-modal" aria-describedby={undefined} onCloseAutoFocus={event=>{event.preventDefault();trigger.current?.focus({preventScroll:true});}}>
     <header>
      <Dialog.Title>Imagem gerada</Dialog.Title>
      <Dialog.Close aria-label="Fechar imagem ampliada"><X size={21} aria-hidden="true"/></Dialog.Close>
     </header>
     <img src={src} alt={alt}/>
     <a download={filename} href={src}><Download size={16} aria-hidden="true"/> Baixar imagem</a>
    </Dialog.Content>
   </Dialog.Portal>
  </Dialog.Root>
  <a download={filename} href={src}><Download size={16} aria-hidden="true"/> Baixar imagem</a>
 </figure>;
}
function AttachmentThumbnail({db,shop,id,index}:{db:SupabaseClient;shop:string;id:string;index:number}){
 const [src,setSrc]=useState(""),[failed,setFailed]=useState(false);
 useEffect(()=>{let active=true,url="";const abort=new AbortController();
 void(async()=>{try{const query=new URLSearchParams({shop,image:id,attachment:String(index)});const response=await fetch("/api/ai?"+query,{headers:{Authorization:"Bearer "+await token(db)},signal:abort.signal});if(!response.ok)throw Error();url=URL.createObjectURL(await response.blob());if(active)setSrc(url);else URL.revokeObjectURL(url);}catch{if(active)setFailed(true);}})();
 return()=>{active=false;abort.abort();if(url)URL.revokeObjectURL(url);};
 },[db,shop,id,index]);
 return src?<a href={src} target="_blank" rel="noreferrer" aria-label={"Abrir referência "+(index+1)}><img src={src} alt={"Referência enviada "+(index+1)}/></a>:<span className="ai-attachment-placeholder">{failed?"Indisponível":"Carregando…"}</span>;
}
function ProposalCard({proposal,applied,busy,onConfirm,products}:{proposal:Proposal;applied:boolean;busy:boolean;onConfirm:()=>void;products:Product[]}){
 if(proposal.action==="update_product"||proposal.action==="adjust_stock"||proposal.action==="confirm_order"||proposal.action==="cancel_order"){
  const labels={update_product:"Editar produto",adjust_stock:"Ajustar estoque",confirm_order:"Confirmar venda",cancel_order:"Cancelar pedido"};
  const expected=proposal.expected??{};
  return <section className="ai-proposal" aria-label="Proposta de alteração"><header>{proposal.action==="update_product"||proposal.action==="adjust_stock"?<ProductThumbnail src={proposal.action==="update_product"?productPhoto(products.find(p=>p.id===proposal.target_id)):productPhoto(products.find(p=>p.variants.some(v=>v.id===proposal.target_id)),products.flatMap(p=>p.variants).find(v=>v.id===proposal.target_id))} />:<span className="ai-proposal-icon"><Package size={21}/></span>}<div><small>{labels[proposal.action]}</small><h3>{proposal.target_label??"Destino verificado"}</h3></div>{applied&&<CheckCircle2 size={21}/>}</header>
   {proposal.action==="update_product"&&<ul>{proposal.name!==null&&<li><span>Nome</span><span>{proposal.name}</span></li>}{proposal.description!==null&&<li><span>Descrição</span><span>{proposal.description||"Remover descrição"}</span></li>}{proposal.price_cents!==null&&<li><span>Preço base</span><span>{typeof expected.price_cents==="number"?centsBRL(expected.price_cents)+" → ":""}{centsBRL(proposal.price_cents)}</span></li>}{proposal.visible!==null&&<li><span>Visibilidade</span><span>{proposal.visible?"Publicar produto":"Ocultar produto"}</span></li>}</ul>}
   {proposal.action==="adjust_stock"&&<><p>{proposal.stock_delta>0?"+":""}{proposal.stock_delta} unidades · {proposal.reason}</p>{typeof expected.stock==="number"&&<p>Estoque: {expected.stock} → {expected.stock+proposal.stock_delta}</p>}</>}
   {(proposal.action==="confirm_order"||proposal.action==="cancel_order")&&<><p>{typeof expected.total_cents==="number"?centsBRL(expected.total_cents):""}</p><p>{proposal.action==="confirm_order"?"Confirma a venda e debita o estoque.":expected.confirmed_at?"Cancela a venda e devolve os itens ao estoque.":"Cancela o pedido pendente sem alterar estoque."}</p></>}
   {applied?<p className="ai-success"><CheckCircle2 size={17}/> Alteração concluída.</p>:<><p>Revise antes de confirmar. Se os dados mudarem, a proposta será recusada.</p><RippleButton type="button" disabled={busy} onClick={onConfirm}>{labels[proposal.action]}</RippleButton></>}
  </section>;
 }
 if(proposal.action!=="create_product"&&proposal.action!=="create_category")return null;
 const product=proposal.action==="create_product";
 return <section className="ai-proposal" aria-label="Proposta de cadastro">
  <header><span className="ai-proposal-icon">{product?<Package size={21}/>:<Tags size={21}/>}</span><div><small>{product?"Novo produto · oculto para revisão":"Nova categoria"}</small><h3>{proposal.name}</h3></div>{applied&&<CheckCircle2 size={21}/>}</header>
  {product&&<><strong>{centsBRL(proposal.price_cents)}</strong><p>{proposal.description||"Sem descrição"}</p><p>Categoria: {proposal.category||"Sem categoria"}</p><ul>{proposal.variants.map(v=><li key={v.label}><span>{v.label}{Object.entries(v.attributes).map(([key,value])=>" · "+key+": "+value).join("")}</span><span>{v.stock} un. · {v.price_cents===null?"Preço base":centsBRL(v.price_cents)}</span></li>)}</ul></>}
  {applied?<p className="ai-success"><CheckCircle2 size={17}/> Cadastro concluído.</p>:<><p>Confira os dados. Nada será cadastrado sem sua confirmação.</p><RippleButton type="button" disabled={busy} onClick={onConfirm}>{product?"Confirmar cadastro do produto oculto":"Confirmar criação da categoria"}</RippleButton></>}
 </section>;
}
type Props={db:SupabaseClient;shop:string;products?:Product[];onApplied:(purpose?:Purpose)=>void|Promise<void>};
export function AIWorkspace(props:Props){return <ShopAIWorkspace key={props.shop} {...props}/>;}
function mergeTurns(...pages:Turn[][]){const map=new Map<string,Turn>();for(const page of pages)for(const turn of page)map.set(turn.id,turn);return [...map.values()].sort((a,b)=>a.created_at.localeCompare(b.created_at)||a.id.localeCompare(b.id));}
function ShopAIWorkspace({db,shop,onApplied,products=[]}:Props){
 const [data,setData]=useState<WorkspaceState>(),[loading,setLoading]=useState(true),[error,setError]=useState("");
 const [brief,setBrief]=useState<StudioBrief>({});
 const [showBrief,setShowBrief]=useState(false);
 const [refreshStatus,setRefreshStatus]=useState<"idle"|"loading"|"done">("idle");
 const [mode,setMode]=useState<Mode>("assistant"),[purpose,setPurpose]=useState<Purpose>("banner");
 const [conversation,setConversation]=useState<string>(()=>crypto.randomUUID());
 const toast=useActionNotification();
 const [prompt,setPrompt]=useState(""),[busy,setBusy]=useState(false),[historyOpen,setHistoryOpen]=useState(false),[gallery,setGallery]=useState(false),[statement,setStatement]=useState(false);
 const [archive,setArchive]=useState<Turn[]>([]),[olderHasMore,setOlderHasMore]=useState<boolean>(),[historyBusy,setHistoryBusy]=useState(false);
 const acceptState=useCallback((next:WorkspaceState)=>{setData(next);setArchive(prev=>mergeTurns(prev,next.turns));},[]);
 const [attachments,setAttachments]=useState<{file:File;url:string}[]>([]);
 const [pending,setPending]=useState<{prompt:string; attachments:typeof attachments}>();
 const attachmentRef=useRef(attachments),fileInput=useRef<HTMLInputElement>(null);
 attachmentRef.current=attachments;
 useEffect(()=>()=>{for(const item of attachmentRef.current)URL.revokeObjectURL(item.url);},[]);
 function clearAttachments(){for(const item of attachmentRef.current)URL.revokeObjectURL(item.url);setAttachments([]);attachmentRef.current=[];}
 function addFiles(files:FileList|null){if(!files)return;const list=Array.from(files);if(attachmentRef.current.length+list.length>4||list.some(f=>!["image/jpeg","image/png","image/webp"].includes(f.type)||!f.size||f.size>5*1024*1024)){setError("Envie até 4 imagens JPG, PNG ou WEBP de até 5 MB cada.");return;}setError("");const next=[...attachmentRef.current,...list.map(file=>({file,url:URL.createObjectURL(file)}))];attachmentRef.current=next;setAttachments(next);}
 function removeAttachment(index:number){const old=attachmentRef.current;const item=old[index];if(!item)return;URL.revokeObjectURL(item.url);const next=old.filter((_,i)=>i!==index);attachmentRef.current=next;setAttachments(next);}
 const live=useRef<HTMLDivElement>(null),running=useRef(false);
 const refresh=useCallback(async()=>{try{acceptState(await call(db,{op:"state",shop}));setError("");return true;}catch(e){setError(userErrorMessage(e,"Não foi possível consultar a Katálu IA. Tente novamente."));return false;}finally{setLoading(false);}},[db,shop,acceptState]);
 useEffect(()=>{void refresh();},[refresh]);
 async function refreshBalance(){
  if(running.current||loading)return;
  running.current=true;
  setRefreshStatus("loading");
  try{setRefreshStatus(await refresh()?"done":"idle");}
  finally{running.current=false;}
 }
 const refreshing=refreshStatus==="loading";
 const turns=archive;
 const hasMore=olderHasMore??data?.history_has_more??false;
 async function loadOlder(){
  const first=turns[0];if(!first||!hasMore||running.current)return;
  running.current=true;setHistoryBusy(true);setError("");
  try{const page=await aiRequest<HistoryPage>(db,{op:"history",shop,before:{created_at:first.created_at,id:first.id}});setArchive(prev=>mergeTurns(page.turns,prev));setOlderHasMore(page.history_has_more);}
  catch(e){setError(userErrorMessage(e,"Não foi possível carregar o histórico anterior."));}
  finally{running.current=false;setHistoryBusy(false);}
 }
 const visible=turns.filter(t=>t.conversation_id===conversation);
 const reserved=(data?.turns??[]).some(t=>t.state==="reserved");
 useEffect(()=>{live.current?.scrollTo({top:live.current.scrollHeight,behavior:"auto"});},[data,conversation,pending,gallery]);
 function newConversation(next:Mode=mode){clearAttachments();setMode(next);setConversation(crypto.randomUUID());setPrompt("");setGallery(false);setStatement(false);setHistoryOpen(false);setError("");}
 const conversations=Array.from(new Map(turns.map(t=>[t.conversation_id,t])).values()).reverse();
 const moreHistory=hasMore&&<button type="button" className="ai-gallery-link" disabled={busy||historyBusy} onClick={()=>void loadOlder()}>{historyBusy?"Carregando histórico…":"Carregar histórico anterior"}</button>;
 async function send(event:FormEvent){
  event.preventDefault();
  const value=prompt.trim()||(attachments.length?(mode==="studio"?"Crie uma arte usando as imagens anexadas.":"Analise as imagens anexadas."):"");if(!value||running.current||!data?.enabled||reserved)return;
  const routed=mode==="assistant"?studioIntent(value):undefined;
  const nextMode=routed?"studio":mode;
  const nextPurpose=routed??(mode==="assistant"?"chat":purpose);
  const nextConversation=routed?crypto.randomUUID():conversation;
  if(routed){setMode("studio");setPurpose(routed);setConversation(nextConversation);}
  const submitted={prompt,attachments};
  running.current=true;setRefreshStatus("idle");setBusy(true);setPending({prompt:value,attachments});setPrompt("");setError("");
  try{
   const result=await aiRequest<WorkspaceState>(db,{op:"send",shop,id:crypto.randomUUID(),conversation:nextConversation,mode:nextMode,purpose:nextPurpose,prompt:value,...(nextMode==="studio"?{brief}:{})},submitted.attachments.map(a=>a.file));
   acceptState(result);clearAttachments();
  }catch(e){
   await refresh();setPrompt(submitted.prompt);
   const message=userErrorMessage(e,"Não foi possível enviar a mensagem. Tente novamente.");
   setError(message);
   if(message===studioMessages.brief)setShowBrief(true);
  }
  finally{setPending(undefined);running.current=false;setBusy(false);}
 }
 async function confirm(turn:Turn){
  if(running.current||!data?.enabled||reserved)return;
  running.current=true;setBusy(true);setError("");
  try{acceptState(await call(db,{op:"confirm",shop,id:turn.id}));setArchive(prev=>prev.map(t=>t.id===turn.id?{...t,applied_at:t.applied_at??new Date().toISOString()}:t));await onApplied();toast("success","Cadastro concluído pela Katálu IA.");}
  catch(e){setError(userErrorMessage(e,"Não foi possível concluir o cadastro. Confira os dados e tente novamente."));}
  finally{running.current=false;setBusy(false);}
 }
 async function applyImage(t:Turn,target:string){
  if(running.current||!data?.enabled||reserved)return;
  running.current=true;setBusy(true);setError("");
  try{acceptState(await call(db,{op:"apply_image",shop,id:t.id,target}));setArchive(prev=>prev.map(row=>row.id===t.id?{...row,applied_at:row.applied_at??new Date().toISOString()}:row));await onApplied(t.purpose);toast("success","Imagem aplicada à loja.");}
  catch(e){setError(userErrorMessage(e,"Não foi possível aplicar a imagem. Confira o destino."));}
  finally{running.current=false;setBusy(false);}
 }
 const application=(t:Turn)=>t.purpose==="logo"?null:<ImageApplication products={products} turn={t} shop={shop} targets={data?.targets} disabled={busy||reserved||!data?.enabled} onApply={target=>void applyImage(t,target)}/>;
 return <section className="ai-workspace" aria-label="Katálu IA"><h1 className="sr-only">Katálu IA</h1>
  <aside className="ai-history" data-open={historyOpen} aria-label="Histórico de conversas">
   <div className="ai-history-top"><span className="ai-mark"><Sparkles size={22}/></span><strong>Katálu IA</strong><button className="ai-mobile-close" type="button" onClick={()=>setHistoryOpen(false)} aria-label="Fechar histórico">×</button></div>
   <RippleButton className="ai-new" type="button" disabled={busy} onClick={()=>newConversation()}><Plus size={17}/> Nova conversa</RippleButton>
   <div className="ai-history-list"><small>CONVERSAS RECENTES</small>{conversations.length?conversations.map(t=><button type="button" disabled={busy} key={t.conversation_id} aria-current={!gallery&&!statement&&conversation===t.conversation_id?"page":undefined} onClick={()=>{clearAttachments();setMode(t.mode);if(t.mode==="studio")setPurpose(t.purpose);setConversation(t.conversation_id);setGallery(false);setHistoryOpen(false);setPrompt("");setError("");}}>{t.mode==="studio"?<ImageIcon size={16}/>:<MessageSquare size={16}/>}<span>{t.prompt}</span></button>):<p>Nenhuma conversa ainda.</p>}{moreHistory}</div>
   <button type="button" className="ai-gallery-link" disabled={busy} aria-pressed={gallery} onClick={()=>{setGallery(true);setStatement(false);setHistoryOpen(false);}}><ImageIcon size={18}/> Minha galeria</button>
   <button type="button" className="ai-gallery-link" disabled={busy||historyBusy} aria-pressed={statement} onClick={()=>{setStatement(true);setGallery(false);setHistoryOpen(false);}}>Extrato de créditos</button>
   <div className="ai-private">Histórico exclusivo da sua loja.</div>
  </aside>
  <div className="ai-main">
   <header className="ai-top"><button type="button" className="ai-history-toggle" aria-label="Abrir histórico de conversas" aria-expanded={historyOpen} onClick={()=>setHistoryOpen(!historyOpen)}><PanelLeft size={20}/></button>
    <div className="ai-modes vitrina-segments" role="group" aria-label="Modo da IA"><AnimatedBackground activeId={mode}>{([{id:"assistant",label:"Assistente da loja",icon:MessageSquare},{id:"studio",label:"Estúdio de imagens",icon:ImageIcon}] as const).map(({id,label,icon:Icon})=><button type="button" key={id} data-id={id} aria-pressed={!gallery&&!statement&&mode===id} disabled={busy} onClick={()=>{if(mode!==id||gallery||statement)newConversation(id);}}><Icon size={17}/>{label}</button>)}</AnimatedBackground></div>
    <div className="ai-balance"><TopupDialog db={db} shop={shop} data={data} onRefresh={async()=>{await refresh();}} disabled={busy||loading||refreshing}/><button type="button" className="ai-refresh" aria-label="Atualizar saldo e histórico" title="Atualizar saldo e histórico" aria-busy={refreshing} disabled={busy||loading||historyBusy||refreshing} onClick={()=>void refreshBalance()}>{refreshing?<Clock3 size={16} aria-hidden="true"/>:<RefreshCw size={16} aria-hidden="true"/>}</button></div>
   </header>
   <div className="ai-quota">{data?.metered_enabled?<><span><strong>{formatCredits(data.free_credits??0)}</strong> gratuitos</span><span>Degustação única de 250 créditos, sem renovação</span><span>Créditos gratuitos usados primeiro</span></>:<><span>{data?data.images_left:"—"} imagens da semana</span><span>{data?data.text_left:"—"} mensagens gratuitas</span><span>Sem renovação gratuita</span>{data?.topups_enabled&&<span>Após a cota: {formatCredits((data.text_cents??0)*10)}/tarefa · {formatCredits((data.image_cents??0)*10)}/imagem</span>}</>}<span role="status">{refreshing?"Atualizando saldo…":refreshStatus==="done"?"Saldo atualizado.":""}</span></div>
   {!loading&&data&&!data.enabled&&<div className="ai-notice"><AlertCircle size={18}/> {data.wallet_blocked?"Saldo bloqueado para conciliação. Procure o suporte.":"A inteligência artificial ainda não está liberada para esta loja."}</div>}
   {reserved&&<div className="ai-notice" role="status"><Clock3 size={18}/> Existe uma solicitação em processamento ou conciliação. Atualize o histórico antes de continuar.</div>}
   {error&&<div className="ai-error"><ActionFeedback kind="error" message={error}/> <button type="button" disabled={busy||refreshing} onClick={()=>void refreshBalance()}>Atualizar</button></div>}
   <div className="ai-stream" ref={live} aria-busy={loading||busy} aria-label={statement?"Extrato de créditos":gallery?"Galeria de imagens":"Conversa"}>
    {loading?<div className="ai-welcome" role="status">Carregando seu espaço de IA…</div>:statement?<CreditStatement db={db} shop={shop}/>:gallery?<div className="ai-gallery"><h2>Minhas imagens</h2><p>Artes geradas para a sua loja.</p><div>{turns.filter(t=>t.has_image).map(t=><article key={t.id}><PrivateImage db={db} shop={shop} id={t.id}/>{application(t)}<p>{t.prompt}</p></article>)}</div>{!turns.some(t=>t.has_image)&&<p>As imagens geradas aparecerão aqui.</p>}{moreHistory}</div>:<>
     {!visible.length&&!pending&&<div className="ai-welcome"><span className="ai-welcome-mark"><Sparkles size={33}/></span><h2>{mode==="assistant"?"O que vamos fazer na sua loja hoje?":"Vamos criar algo para sua vitrine?"}</h2><p>{mode==="assistant"?"Crie produtos, consulte vendas, ajuste estoque ou administre pedidos. Você aprova as alterações.":"Descreva uma arte para seu banner, categoria ou produto."}</p><div className="ai-suggestions">{(mode==="assistant"?["Cadastre uma camiseta por R$ 79,90","Crie a categoria Lançamentos"]:["Crie um banner de lançamento","Crie uma imagem para minha categoria"]).map(value=><button key={value} type="button" disabled={!data?.enabled||busy} onClick={()=>setPrompt(value)}>{value}</button>)}</div></div>}
     {visible.map(t=><article key={t.id} className="ai-turn"><div className="ai-user">{!!t.attachment_count&&<div className="ai-attachment-grid">{Array.from({length:t.attachment_count},(_,index)=><AttachmentThumbnail key={index} db={db} shop={shop} id={t.id} index={index}/>)}</div>}{t.prompt}</div><div className="ai-assistant"><span className="ai-avatar"><Sparkles size={18}/></span><div className="ai-reply">{t.state==="complete"?<><p>{t.reply}</p>{t.credits_used!==undefined&&<small className="ai-consumption">{formatCredits(t.credits_used,t.pricing_version!==undefined&&!t.pricing_version?.startsWith("v4-"))} consumidos{t.free_credits_used?` · ${formatCredits(t.free_credits_used,t.pricing_version!==undefined&&!t.pricing_version?.startsWith("v4-"))} gratuitos`:null}{t.paid_credits_used?` · ${formatCredits(t.paid_credits_used,t.pricing_version!==undefined&&!t.pricing_version?.startsWith("v4-"))} da carteira`:null}</small>}{t.has_image&&<><PrivateImage db={db} shop={shop} id={t.id} revealOnLoad={t.id===visible.at(-1)?.id}/>{application(t)}</>}{t.proposal&&<ProposalCard products={products} proposal={t.proposal} applied={!!t.applied_at} busy={busy||reserved||!data?.enabled} onConfirm={()=>void confirm(t)}/>}</>:<p>{t.state==="failed"?"Não foi possível concluir esta solicitação.":"Solicitação em processamento ou conciliação."}</p>}</div></div></article>)}
     {pending&&<div className="ai-turn"><div className="ai-user">{pending.attachments.length>0&&<div className="ai-attachment-grid">{pending.attachments.map(a=><img key={a.url} src={a.url} alt="Referência em envio"/>)}</div>}{pending.prompt}</div><p className="ai-thinking" role="status"><Sparkles size={17}/> {mode==="studio"?"Criando sua imagem…":"Preparando resposta…"}</p></div>}
    </>}
   </div>
   {!gallery&&!statement&&<form className="ai-composer" onSubmit={send}>
    {mode==="studio"&&<div className="ai-purpose" role="group" aria-label="Tipo de imagem">{([{id:"banner",label:`Banner ${storefrontBanner.ratio}`},{id:"logo",label:"Logo"},{id:"category",label:"Categoria 1:1"},{id:"product",label:"Produto 1:1"}] as const).map(p=><button key={p.id} type="button" aria-pressed={purpose===p.id} disabled={busy} onClick={()=>setPurpose(p.id)}>{p.label}</button>)}</div>}
    {mode==="studio"&&(purpose==="banner"||purpose==="logo")&&<details className="ai-brief" open={showBrief} onToggle={event=>setShowBrief(event.currentTarget.open)}>
     <summary>Informações da arte</summary>
     <div>
      <label>Segmento<input value={brief.segment??""} placeholder="Usar o segmento da loja" maxLength={120} disabled={busy} onChange={event=>setBrief({...brief,segment:event.target.value})}/></label>
      <label>Paleta de cores<input value={brief.palette??""} placeholder="Usar as cores da loja" maxLength={120} disabled={busy} onChange={event=>setBrief({...brief,palette:event.target.value})}/></label>
     </div>
    </details>}
    {!pending&&attachments.length>0&&<div className="ai-attachment-grid ai-attachment-preview">{attachments.map((a,index)=><div key={a.url}><img src={a.url} alt={"Anexo "+(index+1)}/><button type="button" disabled={busy} aria-label={"Remover anexo "+(index+1)} onClick={()=>removeAttachment(index)}><X size={15}/></button></div>)}</div>}
    <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden aria-label="Selecionar imagens" onChange={e=>{addFiles(e.currentTarget.files);e.currentTarget.value="";}}/>
    <label className="sr-only" htmlFor="ai-prompt">Mensagem para a Katálu IA</label><textarea id="ai-prompt" value={prompt} onChange={e=>setPrompt(e.target.value)} placeholder={mode==="assistant"?"Descreva a tarefa que deseja realizar…":"Descreva a imagem que deseja criar…"} rows={2} maxLength={3000} disabled={!data?.enabled||busy||reserved} onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();e.currentTarget.form?.requestSubmit();}}}/>
    {data?.metered_enabled&&<p className="ai-credit-estimate">{mode==="assistant"?"Mínimo de 6 créditos por mensagem processada. A reserva depende da mensagem, histórico e anexos.":<>Reserva de imagem: até {formatCredits(Math.min(data.image_max_credits??6000,(data.free_credits??0)+(data.paid_enabled?(data.balance_credits??0):0)))}. Saldo mínimo para iniciar: {formatCredits(data.image_min_credits??750)}.</>} O débito segue o consumo medido, com mínimo de 6 créditos; o restante será liberado.</p>}
    <div className="ai-composer-footer"><button type="button" className="ai-attach-button" aria-label="Anexar imagens" title="Anexar imagens (até 4)" disabled={!data?.enabled||busy||reserved||attachments.length>=4} onClick={()=>fileInput.current?.click()}><Paperclip size={20}/></button><small>{mode==="assistant"?"Confira os dados antes de confirmar.":"A imagem é salva na sua galeria privada."}</small><RippleButton type="submit" aria-label="Enviar mensagem" disabled={!data?.enabled||busy||reserved||(!prompt.trim()&&!attachments.length)}><ArrowUp size={21}/></RippleButton></div>
   </form>}
   <footer className="ai-footer">A IA pode cometer erros. Revise os dados e as artes. Não compartilhe senhas ou dados sensíveis.</footer>
  </div>
 </section>;
}
