import { userErrorMessage } from "../lib/user-errors";
import { useRef,useState,type ReactNode,type DragEvent } from "react";
import { UploadCloud,CheckCircle2,AlertCircle,LoaderCircle } from "lucide-react";
import { motion,useReducedMotion } from "motion/react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { uploadImage } from "../lib/media";
import { prepareCatalogImage, type CatalogImageKind } from "../lib/prepare-catalog-image";
import "./media-field.css";
export function MediaField({db,shop,area,count=1,onUploaded,onUploadChange,label,imageKind=area,foundation=false}:{
 foundation?:boolean;db:SupabaseClient;shop:string;area:"logo"|"product";imageKind?:CatalogImageKind;count?:number;label?:ReactNode;onUploaded:(urls:string[])=>void;onUploadChange?:(busy:boolean)=>void;
}){
 const [busy,setBusy]=useState(false),[dragging,setDragging]=useState(false);
 const [progress,setProgress]=useState<{done:number;total:number}>();
 const [message,setMessage]=useState(""),[failed,setFailed]=useState(false);
 const running=useRef(false),reduce=useReducedMotion();
 async function upload(files:File[]){
  if(!files.length||running.current)return;
  setDragging(false);setFailed(false);setMessage("");
  if(files.length>count){setFailed(true);setMessage("Selecione até "+count+" imagens.");return;}
  running.current=true;setBusy(true);onUploadChange?.(true);setProgress({done:0,total:files.length});
  const urls:string[]=[];
  try{for(const file of files){urls.push(await uploadImage(db,shop,area,await prepareCatalogImage(file,imageKind)));setProgress({done:urls.length,total:files.length});}setMessage(files.length===1?"Imagem enviada.":files.length+" imagens enviadas.");}
  catch(error){setFailed(true);setMessage((urls.length?urls.length === 1 ? "Uma imagem foi enviada. " : urls.length + " imagens foram enviadas. ":"")+userErrorMessage(error, "Não foi possível enviar a imagem. Tente novamente."));}
  finally{try{if(urls.length)onUploaded(urls);}finally{running.current=false;setBusy(false);onUploadChange?.(false);}}
 }
 function drop(event:DragEvent<HTMLDivElement>){event.preventDefault();setDragging(false);void upload(Array.from(event.dataTransfer.files));}
 const caption=label??(area==="logo"?"Enviar logo":"Enviar fotos");
 return <div className={foundation?"pt-editor-upload":"media-upload"} data-dragging={dragging} data-compact={!!label} aria-busy={busy}
    onDragOver={e=>{e.preventDefault();if(!busy)setDragging(true);}} onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node|null))setDragging(false);}} onDrop={drop}>
   <label className={foundation?"pt-editor-upload-control":"media-picker"}><span className={foundation?"pt-editor-icon":"media-upload-symbol"} aria-hidden="true">{busy?<LoaderCircle size={19} className={foundation?"ui-button-spinner":"media-spin"}/>:<UploadCloud size={19}/>}</span>{caption}<input className={foundation?"ui-sr-only":"sr-only"} type="file" accept="image/jpeg,image/png,image/webp,image/avif" multiple={count>1} disabled={busy} onChange={e=>{const files=Array.from(e.currentTarget.files??[]);e.currentTarget.value="";void upload(files);}}/></label>
   {!label&&<small>Arraste arquivos ou clique para selecionar. Até 5 MB por imagem.</small>}
   {busy&&progress&&(foundation?<div className="pt-editor-stack"><span role="status">{progress.done} de {progress.total} imagens enviadas</span><progress className="pt-editor-progress" aria-label="Imagens enviadas" value={progress.done} max={progress.total}/></div>:<div className="media-upload-progress"><span role="status">{progress.done} de {progress.total} imagens enviadas</span><div role="progressbar" aria-label="Imagens enviadas" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.done}><motion.span initial={false} animate={{width:progress.done/progress.total*100+"%"}} transition={{duration:reduce?0:.25}}/></div></div>)}
   {message&&<p className={foundation?"pt-editor-upload-status":"media-upload-status"} role={failed?"alert":"status"} data-error={failed}>{failed?<AlertCircle size={15} aria-hidden="true"/>:<CheckCircle2 size={15} aria-hidden="true"/>}{message}</p>}
 </div>;
}
