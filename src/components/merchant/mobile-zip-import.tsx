import {useCallback,useEffect,useRef,useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {FileArchive,UploadCloud,CheckCircle2,RefreshCw} from "lucide-react";
import "./mobile-zip-import.css";

type Job={
 id:string;name:string;size:number;state:string;parts:number[];
 uploadedBytes:number;uploadedParts:number;requiredParts:number;
 photosDone:number;photosTotal:number;productsDone:number;productsTotal:number;
 error:string|null;cleanupPending:boolean;
};
type Props={db:SupabaseClient;shop:string;refresh:()=>Promise<void>};
const partSize=5*1024*1024,maxSize=150*1024*1024;
const storedKey=(shop:string)=>"katalu-mobile-zip-job-"+shop;
const active=new Set(["queued","scanning","photos","products"]);
function progress(job:Job){
 if(job.state==="uploading")return Math.floor(100*job.uploadedBytes/job.size);
 if(job.state==="scanning")return 1;
 if(job.state==="photos")return job.photosTotal?Math.floor(100*job.photosDone/job.photosTotal):100;
 if(job.state==="products")return job.productsTotal?Math.floor(100*job.productsDone/job.productsTotal):100;
 return job.state==="completed"?100:0;
}
function phase(job:Job){
 switch(job.state){
  case "uploading":return "Enviando ZIP para o servidor";
  case "queued":return "ZIP recebido. Aguardando processamento automático";
  case "scanning":return "Conferindo o ZIP no servidor";
  case "photos":return "Salvando as fotos dos produtos";
  case "products":return "Cadastrando produtos, categorias e variações";
  case "completed":return job.cleanupPending?"Produtos importados. Finalizando limpeza do ZIP":"Importação concluída. ZIP excluído";
  case "failed":return "Não foi possível concluir a importação";
  default:return "Importação";
 }
}
export function MobileZipImport({db,shop,refresh}:Props){
 const [job,setJob]=useState<Job|null>(null);
 const [file,setFile]=useState<File|null>(null);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [expanded,setExpanded]=useState(false);
 const [ready,setReady]=useState(false);
 const started=useRef(false),busyRef=useRef(false),finished=useRef<string|null>(null);
 const request=useCallback(async(method:"GET"|"POST",path:string,opts?:{body?:BodyInit;headers?:Record<string,string>})=>{
  const {data,error:sessionError}=await db.auth.getSession();
  const token=data.session?.access_token;
  if(sessionError||!token)throw Error("Sua sessão expirou. Entre novamente para continuar.");
  const response=await fetch("/api/catalog-import-mobile"+path,{
   method,headers:{Authorization:"Bearer "+token,"X-Shop":shop,...opts?.headers},body:opts?.body,
   cache:"no-store",
  });
  const result=await response.json().catch(()=>null);
  if(!response.ok)throw Error(result?.message||"Não foi possível confirmar a etapa da importação.");
  return result as {job:Job|null};
 },[db,shop]);
 const update=useCallback(async(id?:string)=>{
  const url="?shop="+encodeURIComponent(shop)+(id?"&job="+encodeURIComponent(id):"");
  const result=await request("GET",url);
  const current=result.job;
  if(current){
   setJob(current);
   localStorage.setItem(storedKey(shop),current.id);
   if(current.state==="completed"&&finished.current!==current.id){
    finished.current=current.id;
    void refresh().catch(()=>{});
   }
  }
  return current;
 },[request,shop,refresh]);
 useEffect(()=>{
  if(started.current)return;
  started.current=true;
  const id=localStorage.getItem(storedKey(shop))??undefined;
  void update(id).catch(()=>update().catch(()=>{})).finally(()=>setReady(true));
 },[shop,update]);
 useEffect(()=>{
  if(!job||!active.has(job.state))return;
  const id=window.setInterval(()=>void update(job.id).catch(()=>{}),4000);
  const onFocus=()=>void update(job.id).catch(()=>{});
  window.addEventListener("focus",onFocus);
  return ()=>{clearInterval(id);window.removeEventListener("focus",onFocus);};
 },[job?.id,job?.state,update]);
 async function upload(selected:File){
  if(busyRef.current)return;
  busyRef.current=true;setBusy(true);setError("");
  try{
   if(!/\.zip$/i.test(selected.name)||selected.size===0||selected.size>maxSize)
    throw Error("Escolha um ZIP de até 150 MB.");
   setExpanded(true);
   const startedJob=await request("POST","?action=start",{
    headers:{"Content-Type":"application/json"},
    body:JSON.stringify({name:selected.name,size:selected.size}),
   });
   if(!startedJob.job)throw Error("Não foi possível iniciar o envio.");
   let current=startedJob.job;
   if(current.name!==selected.name||current.size!==selected.size)
    throw Error("Selecione exatamente o mesmo ZIP para retomar.");
   setJob(current);localStorage.setItem(storedKey(shop),current.id);
   if(current.state!=="uploading")return;
   const total=Math.ceil(selected.size/partSize);
   for(let part=1;part<=total;part++){
    if(current.parts.includes(part))continue;
    const piece=selected.slice((part-1)*partSize,Math.min(part*partSize,selected.size));
    const result=await request("POST","?action=part",{
     headers:{"X-Import-Job":current.id,"X-Import-Part":String(part),
      "Content-Type":"application/octet-stream"},
     body:piece,
    });
    if(!result.job)throw Error("O envio não foi confirmado pelo servidor.");
    current=result.job;setJob(current);
   }
   const result=await request("POST","?action=complete",{
    headers:{"X-Import-Job":current.id},
   });
   if(result.job){setJob(result.job);setFile(null);}
  }catch(failure){
   setError(failure instanceof Error?failure.message:"Falha de conexão no envio.");
   const id=localStorage.getItem(storedKey(shop))??undefined;
   void update(id).catch(()=>{});
  }finally{busyRef.current=false;setBusy(false);}
 }
 async function resumeProcessing(){
  if(!job||busyRef.current)return;
  busyRef.current=true;setBusy(true);setError("");
  try{
   const r=await request("POST","?action=resume",{headers:{"X-Import-Job":job.id}});
   if(r.job)setJob(r.job);
  }catch(e){setError(e instanceof Error?e.message:"Não foi possível retomar.");}
  finally{busyRef.current=false;setBusy(false);}
 }
 const uploaded=job?.state==="uploading";
 return <section className="vt-mobile-import" aria-label="Importação de ZIP pelo celular">
  <div className="vt-mobile-import-head">
   <UploadCloud size={24} aria-hidden="true"/>
   <div><h2>Importar ZIP em segundo plano</h2>
    <p>Para quem usa celular: após o envio completo, pode usar o WhatsApp, bloquear a tela ou fechar o painel. O servidor continua o cadastro.</p></div>
  </div>
  <p className="vt-mobile-import-note">O ZIP fica temporariamente no Cloudflare R2, nunca no Supabase Storage. Ao concluir, ele é excluído automaticamente. O importador tradicional acima continua disponível.</p>
  {!expanded&&!job&&<button type="button" className="vt-secondary" disabled={!ready} onClick={()=>setExpanded(true)}>
   <FileArchive size={17} aria-hidden="true"/> Enviar ZIP pelo celular
  </button>}
  {(expanded||job)&&<>
   <label className="vt-mobile-import-picker">
    <FileArchive size={20} aria-hidden="true"/>
    <span>{uploaded?"Selecione o mesmo ZIP para enviar ou retomar as partes restantes":"Selecionar ZIP (até 150 MB)"}</span>
    <input type="file" accept=".zip,application/zip" disabled={busy||Boolean(job&&active.has(job.state))}
     onChange={e=>{const choice=e.currentTarget.files?.[0];e.currentTarget.value="";if(choice){setFile(choice);void upload(choice);}}}/>
   </label>
   {job&&<div className="vt-mobile-import-status" role="status" aria-live="polite">
    <strong>{phase(job)}</strong>
    <span>{job.name}</span>
    <progress value={progress(job)} max={100} aria-label="Progresso da fase atual"/>
    <span>{progress(job)}% da fase atual</span>
    {uploaded&&<p>{job.uploadedParts} de {job.requiredParts} partes enviadas. Durante esta etapa, mantenha o navegador aberto; as partes confirmadas não precisam ser reenviadas.</p>}
    {job.state==="photos"&&<p>{job.photosDone} de {job.photosTotal} fotos.</p>}
    {job.state==="products"&&<p>{job.productsDone} de {job.productsTotal} produtos cadastrados.</p>}
    {job.state==="completed"&&<p><CheckCircle2 size={16} aria-hidden="true"/> Os produtos já estão disponíveis na loja.</p>}
    {job.state==="failed"&&<p>A importação não foi concluída. Os lotes já confirmados não são duplicados ao repetir o mesmo arquivo.</p>}
    {job.state==="queued"&&<button type="button" className="vt-secondary" disabled={busy} onClick={()=>void resumeProcessing()}><RefreshCw size={16} aria-hidden="true"/> Reativar processamento</button>}
   </div>}
   {uploaded&&file&&!busy&&<button type="button" disabled={busy} onClick={()=>void upload(file)}>Retomar envio</button>}
   {job?.state==="completed"&&<button type="button" className="vt-secondary" onClick={()=>{localStorage.removeItem(storedKey(shop));setJob(null);setFile(null);setError("");setExpanded(true);}}>Importar outro ZIP</button>}
   {job?.state==="failed"&&<button type="button" className="vt-secondary" onClick={()=>{localStorage.removeItem(storedKey(shop));setJob(null);setFile(null);setError("");setExpanded(true);}}>Enviar outro ZIP</button>}
  </>}
  {busy&&<p role="status">Confirmando envio…</p>}
  {error&&<p className="vt-error" role="alert">{error}</p>}
 </section>;
}
