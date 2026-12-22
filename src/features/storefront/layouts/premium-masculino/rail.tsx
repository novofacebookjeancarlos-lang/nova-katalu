import {useRef,useState} from "react";
import {motion,useReducedMotion} from "motion/react";
import {ArrowUpRight,ChevronLeft,ChevronRight} from "lucide-react";
import type {Product} from "../../../../lib/catalog";
import type {StorefrontSettings} from "../../config/defaults";
import {productPhotoSources} from "../../../../lib/product-photo";
import {ProductImage} from "./photo";
import {Price} from "./detail";
import {railStep,swingFrames} from "./rail-physics";
export function ProductRail({products,pricing,open}:{products:Product[];pricing?:StorefrontSettings;open:(id:string)=>void}){
 const [index,setIndex]=useState(()=>Math.min(2,products.length-1)),[tilt,setTilt]=useState(0);
 const [drag,setDrag]=useState(0);
 const active=Math.max(0,Math.min(index,products.length-1)),reduce=useReducedMotion();
 const pointer=useRef<{x:number;y:number;time:number}|null>(null), suppress=useRef(false);
 const move=(delta:number)=>setIndex(i=>Math.max(0,Math.min(products.length-1,i+delta)));
 if(!products.length)return null;
 const selected=products[active];
 return <section className="pm-rail" aria-label="Explore as peças">
 <div className="pm-rail-stage" onPointerDown={e=>{if(e.button!==0)return;pointer.current={x:e.clientX,y:e.clientY,time:performance.now()};suppress.current=false;setDrag(0);}} onPointerMove={e=>{const p=pointer.current;if(!p)return;const dx=e.clientX-p.x,dy=e.clientY-p.y;if(Math.abs(dy)>Math.abs(dx)&&Math.abs(dy)>12){pointer.current=null;setDrag(0);return;}if(Math.abs(dx)>8){if(!e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.setPointerCapture(e.pointerId);setDrag(Math.max(-180,Math.min(180,dx)));}}} onPointerCancel={()=>{pointer.current=null;setDrag(0);}} onPointerUp={e=>{const p=pointer.current;pointer.current=null;setDrag(0);if(!p)return;const dx=e.clientX-p.x,v=dx/Math.max(1,performance.now()-p.time);const step=railStep(dx,v);if(step){suppress.current=true;setTilt(v);move(step);}}} onKeyDown={e=>{if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();setTilt(0);move(e.key==="ArrowLeft"?-1:1);}}} onClickCapture={e=>{if(suppress.current){e.preventDefault();e.stopPropagation();suppress.current=false;}}}>
 {products.slice(Math.max(0,active-2),active+3).map(p=>{const offset=products.indexOf(p)-active;return <motion.button key={p.id} type="button" className="pm-rail-piece" data-active={offset===0} initial={false} animate={{x:drag?`calc(${offset*76}% + ${drag}px)`:offset*76+"%",scale:offset===0?1:.82,rotate:reduce?0:swingFrames(tilt).map(angle=>angle+offset*2),opacity:Math.abs(offset)>1?.82:1}} transition={reduce?{duration:0}:{type:"spring",stiffness:170,damping:22,x:drag?{duration:0}:{type:"spring",stiffness:170,damping:22},rotate:{duration:1.5,ease:"linear"}}} aria-label={p.name} tabIndex={offset===0?0:-1} onClick={()=>offset===0?open(p.id):move(offset)}><span className="pm-hanger" aria-hidden="true"/><ProductImage sources={productPhotoSources(p)} alt={p.name} eager/></motion.button>})}
 </div>
 <div className="pm-rail-controls"><button type="button" aria-label="Peça anterior" disabled={active===0} onClick={()=>{setTilt(0);move(-1);}}><ChevronLeft/></button><div className="pm-selection" aria-live="polite"><span>{selected.category} · {active+1} / {products.length}</span><strong>{selected.name}</strong><Price product={selected} settings={pricing}/><button type="button" className="pm-rail-details" onClick={()=>open(selected.id)}>Ver detalhes <ArrowUpRight size={16}/></button></div><button type="button" aria-label="Próxima peça" disabled={active===products.length-1} onClick={()=>{setTilt(0);move(1);}}><ChevronRight/></button></div></section>;
}
