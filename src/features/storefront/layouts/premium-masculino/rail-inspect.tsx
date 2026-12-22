// Lift/return keyframes adapted from STILLFORM (MIT).
import {useLayoutEffect,useRef,useState} from "react";
import {X,ArrowUpRight} from "lucide-react";
import type {Product} from "../../../../lib/catalog";
import type {StorefrontSettings} from "../../config/defaults";
import {productPhotoSources} from "../../../../lib/product-photo";
import {ProductImage} from "./photo";
import {Price} from "./detail";
export function RailInspect({product,pricing,reduced,source,close,open}:{product:Product;pricing?:StorefrontSettings;reduced:boolean;source:()=>DOMRect|null;close:()=>void;open:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null),figure=useRef<HTMLDivElement>(null),closing=useRef(false),animation=useRef<Animation|null>(null);
 const [shown,setShown]=useState(false);
 const drag=useRef<number|null>(null);
 const [angle,setAngle]=useState(0),[view,setView]=useState(0);
 const photos=product.photos.filter(Boolean);
 const hasOther=photos.length>1;
 const flip=(next:number)=>{if(!hasOther)return;setView(next);setAngle(next*180);};
 useLayoutEffect(()=>{
  const d=dialog.current,f=figure.current,from=source();if(!d||!f)return;
  d.showModal();
  const to=f.getBoundingClientRect();
  if(from&&from.width>0&&!reduced&&to.height>0){
   const scale=from.height/to.height,dx=from.left+from.width/2-to.left-to.width/2,dy=from.top-to.top,lift=Math.min(90,Math.abs(dy)*.25+30);
   animation.current=f.animate([{transform:`translate(${dx}px,${dy}px) scale(${scale})`},{transform:`translate(${dx*.4}px,${dy*.4-lift}px) scale(${(scale+1)/2*1.03}) rotate(${dx>0?-2.5:2.5}deg)`,offset:.5},{transform:"none"}],{duration:680,easing:"cubic-bezier(.22,.85,.3,1)"});
  }
  const frame=requestAnimationFrame(()=>setShown(true));
  return ()=>{cancelAnimationFrame(frame);animation.current?.cancel();d.close();};
 // The source and callbacks belong to this mounted inspection only.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[]);
 function dismiss(){
  if(closing.current)return;closing.current=true;setShown(false);
  const f=figure.current,to=source();if(!f||!to||reduced||!to.width){close();return;}
  const from=f.getBoundingClientRect();animation.current?.cancel();
  const scale=to.height/from.height,dx=to.left+to.width/2-from.left-from.width/2,dy=to.top-from.top;
  animation.current=f.animate([{transform:"none"},{transform:`translate(${dx*.6}px,${dy*.6-30}px) scale(${(scale+1)/2})`,offset:.55},{transform:`translate(${dx}px,${dy}px) scale(${scale})`}],{duration:560,easing:"cubic-bezier(.45,0,.55,1)",fill:"forwards"});
  animation.current.onfinish=close;
 }
 return <dialog ref={dialog} className="pm-inspect" data-shown={shown} aria-label={product.name} onCancel={e=>{e.preventDefault();dismiss();}} onClick={e=>{if(e.target===e.currentTarget)dismiss();}}>
 <button type="button" className="pm-inspect-close" onClick={dismiss}>Voltar à arara <X size={18}/></button>
 <div className="pm-inspect-body"><div ref={figure} className="pm-inspect-figure"><div className="pm-inspect-spin" style={{transform:`rotateY(${angle}deg)`}} onPointerDown={e=>{if(reduced)return;drag.current=e.clientX;e.currentTarget.setPointerCapture(e.pointerId);}} onPointerMove={e=>{if(drag.current!==null)setAngle(view*180+Math.max(hasOther?-180:-24,Math.min(hasOther?180:24,(e.clientX-drag.current)*.45)));}} onPointerUp={()=>{drag.current=null;if(hasOther&&Math.abs(angle-view*180)>90)flip(view===0?1:0);else setAngle(view*180);}} onPointerCancel={()=>{drag.current=null;setAngle(view*180);}}><div className="pm-inspect-face"><ProductImage sources={productPhotoSources(product)} alt={product.name} eager/></div>{hasOther&&<div className="pm-inspect-face pm-inspect-reverse"><ProductImage src={photos[1]} alt={product.name+" — outra vista"} eager/></div>}</div></div>
 <div className="pm-inspect-info"><span>{product.category}</span><h2>{product.name}</h2><Price product={product} settings={pricing}/><p>{product.description}</p>{hasOther&&<div className="pm-inspect-views" role="group" aria-label="Vistas da peça"><button type="button" aria-pressed={view===0} onClick={()=>flip(0)}>Foto principal</button><button type="button" aria-pressed={view===1} onClick={()=>flip(1)}>Outra vista</button></div>}<button type="button" className="pm-rail-details" onClick={open}>Ver detalhes e tamanhos <ArrowUpRight size={18}/></button></div></div></dialog>;
}
