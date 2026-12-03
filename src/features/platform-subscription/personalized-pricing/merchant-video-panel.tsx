import {useState,useEffect,useRef} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
type Video={id:string;status:string;duration:number|null};
const endpoint="/api/billing/account?videos=1";
const labels:Record<string,string>={uploading:"Aguardando envio",processing:"Processando",ready:"Disponível na vitrine",rejected:"Rejeitado",deleting:"Exclusão pendente"};
async function durationOf(file:File):Promise<number>{
  const url=URL.createObjectURL(file);
  try{return await new Promise<number>((resolve,reject)=>{
    const video=document.createElement("video");video.preload="metadata";
    const finish=()=>{clearTimeout(timer);video.removeAttribute("src");video.load();};
    const timer=window.setTimeout(()=>{finish();reject(Error("Não foi possível ler o vídeo."));},10000);
    video.onloadedmetadata=()=>{const duration=video.duration;finish();resolve(duration);};
    video.onerror=()=>{finish();reject(Error("Formato de vídeo inválido."));};video.src=url;
  });}finally{URL.revokeObjectURL(url);}
}
async function api(db:SupabaseClient,query:string,body?:object){
  const {data}=await db.auth.getSession();
  if(!data.session)throw Error("Entre novamente para continuar.");
  const res=await fetch(endpoint+query,{method:body?"POST":"GET",headers:{Authorization:"Bearer "+data.session.access_token,...(body?{"Content-Type":"application/json"}:{})},body:body?JSON.stringify(body):undefined,cache:"no-store"});
  const result=await res.json();if(!res.ok)throw Error(result.message||"Não foi possível concluir.");return result;
}
export function MerchantProductVideos({db,productId,onBusy}:{db:SupabaseClient;productId:string;onBusy:(busy:boolean)=>void}){
  const [videos,setVideos]=useState<Video[]>([]),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[error,setError]=useState("");
  const running=useRef(false);
  async function list(){const result=await api(db,"&product="+encodeURIComponent(productId));setVideos(result.videos);}
  useEffect(()=>{void list().catch(e=>setError(e.message));},[db,productId]);
  async function run(task:()=>Promise<void>){
    if(running.current)return;running.current=true;setBusy(true);onBusy(true);setError("");setMessage("");
    try{await task();await list();}catch(e){setError(e instanceof Error?e.message:"Operação indisponível.");await list().catch(()=>{});}
    finally{running.current=false;setBusy(false);onBusy(false);}
  }
  async function upload(file:File){
    await run(async()=>{
      if(!["video/mp4","video/webm","video/quicktime"].includes(file.type)||file.size<=0||file.size>25*1024*1024)throw Error("Envie MP4, WebM ou MOV de até 25 MB.");
      const duration=await durationOf(file);
      if(!Number.isFinite(duration)||duration<=0||duration>10)throw Error("O vídeo deve ter no máximo 10 segundos.");
      const id=crypto.randomUUID();
      const reservation=await api(db,"",{action:"reserve",id,productId,duration});
      const url=new URL(reservation.uploadURL);
      if(url.protocol!=="https:"||url.username||url.password||url.port||!(url.hostname==="upload.videodelivery.net"||url.hostname.endsWith(".cloudflarestream.com")))throw Error("Endereço de envio inválido.");
      const form=new FormData();form.append("file",file);
      const response=await fetch(url,{method:"POST",body:form,credentials:"omit"});
      if(!response.ok)throw Error("Envio não confirmado. Atualize o status antes de tentar novamente.");
      await api(db,"",{action:"refresh",id});
      setMessage("Vídeo enviado. Atualize o status após o processamento.");
    });
  }
  return <section aria-label="Vídeos do produto" style={{display:"grid",gap:12,marginTop:20}}>
    <h3>Vídeos curtos</h3><p>Até 10 segundos por vídeo. O espaço é reservado antes do envio.</p>
    <label>Adicionar vídeo<input type="file" accept="video/mp4,video/webm,video/quicktime" disabled={busy} onChange={e=>{const file=e.currentTarget.files?.[0];e.currentTarget.value="";if(file)void upload(file);}}/></label>
    {error&&<p role="alert" className="vt-error">{error}</p>}{message&&<p role="status">{message}</p>}
    {videos.map(v=><div key={v.id} style={{border:"1px solid #ddd",borderRadius:8,padding:12}}><strong>{labels[v.status]??v.status}</strong>{v.duration!=null&&<p>{v.duration.toFixed(1)} segundos</p>}
      <button type="button" className="vt-secondary" disabled={busy} onClick={()=>void run(async()=>{await api(db,"",{action:"refresh",id:v.id});})}>Atualizar status</button>{" "}
      <button type="button" className="vt-secondary" disabled={busy} onClick={()=>{if(window.confirm("Excluir definitivamente este vídeo?"))void run(async()=>{await api(db,"",{action:"delete",id:v.id,confirmed:true});});}}>Excluir</button></div>)}
    <a href="/checkout">Consultar ou ampliar meu pacote</a>
  </section>;
}
