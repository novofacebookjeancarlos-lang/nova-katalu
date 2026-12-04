import { PreviewImage, usePrivatePreviewSrc } from "../../../features/security-foundation/private-preview";
import {useRef} from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { ChevronLeft,ChevronRight,Maximize2,X } from "lucide-react";
import {motion,useReducedMotion} from "motion/react";
import "./photo-zoom.css";

export function ProductPhotoZoom({photos,active,name,onSelect}:{photos:string[];active:string;name:string;onSelect:(url:string)=>void}){
 const opener=useRef<HTMLButtonElement>(null);
 const reduce=useReducedMotion();
 const previewSrc=usePrivatePreviewSrc(active);
 const index=Math.max(0,photos.indexOf(active));
 const move=(offset:number)=>{const next=photos[(index+offset+photos.length)%photos.length];if(next)onSelect(next);};
 return <Dialog.Root><Dialog.Trigger asChild><button ref={opener} type="button" className="product-photo-zoom" aria-label="Ampliar foto do produto"><Maximize2 size={18} aria-hidden="true"/></button></Dialog.Trigger>
 <Dialog.Portal><Dialog.Overlay className="product-zoom-overlay"/><Dialog.Content className="product-zoom-dialog" onCloseAutoFocus={event=>{event.preventDefault();opener.current?.focus({preventScroll:true});}} onKeyDown={e=>{if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();move(e.key==="ArrowLeft"?-1:1);}}}>
 <header><div><Dialog.Title>{name}</Dialog.Title><Dialog.Description>Foto {index+1} de {photos.length}</Dialog.Description></div><Dialog.Close asChild><button type="button" aria-label="Fechar ampliação"><X size={24}/></button></Dialog.Close></header>
 <div className="product-zoom-stage"><motion.img key={active} src={previewSrc} alt={name} initial={reduce?false:{scale:.98}} animate={{scale:1}} transition={{duration:reduce?0:.24}}/>{photos.length>1&&<><button type="button" className="product-zoom-previous" aria-label="Foto anterior" onClick={()=>move(-1)}><ChevronLeft size={24}/></button><button type="button" className="product-zoom-next" aria-label="Próxima foto" onClick={()=>move(1)}><ChevronRight size={24}/></button></>}</div>
 {photos.length>1&&<div className="product-zoom-thumbs" role="group" aria-label="Fotos ampliadas">{photos.map((url,i)=><button type="button" key={url} aria-label={"Ampliar foto "+(i+1)} aria-pressed={url===active} onClick={()=>onSelect(url)}><PreviewImage src={url} alt="" loading="lazy"/></button>)}</div>}
 </Dialog.Content></Dialog.Portal></Dialog.Root>;
}
