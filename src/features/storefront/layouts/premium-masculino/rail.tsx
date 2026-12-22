import {useRef,useState} from "react";
import {motion,useReducedMotion} from "motion/react";
import {ChevronLeft,ChevronRight} from "lucide-react";
import type {Product} from "../../../../lib/catalog";
import {productPhotoSources} from "../../../../lib/product-photo";
import {ProductImage} from "./photo";
import {railStep,swingFrames} from "./rail-physics";
export function ProductRail({products,open}:{products:Product[];open:(id:string)=>void}){
 const [index,setIndex]=useState(0),[tilt,setTilt]=useState(0);
 const active=Math.min(index,products.length-1),reduce=useReducedMotion();
 const pointer=useRef<{x:number;time:number}|null>(null), suppress=useRef(false);
 const move=(delta:number)=>setIndex(i=>Math.max(0,Math.min(products.length-1,i+delta)));
 if(!products.length)return null;
 return <section className="pm-rail" aria-label="Explore as peças">
 <div className="pm-rail-stage" onPointerDown={e=>{if(e.button!==0)return;pointer.current={x:e.clientX,time:performance.now()};suppress.current=false;}} onPointerCancel={()=>{pointer.current=null;}} onPointerUp={e=>{const p=pointer.current;pointer.current=null;if(!p)return;const dx=e.clientX-p.x,v=dx/Math.max(1,performance.now()-p.time);const step=railStep(dx,v);if(step){suppress.current=true;setTilt(v);move(step);}}} onKeyDown={e=>{if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();setTilt(0);move(e.key==="ArrowLeft"?-1:1);}}} onClickCapture={e=>{if(suppress.current){e.preventDefault();e.stopPropagation();suppress.current=false;}}}>
 {products.slice(Math.max(0,active-2),active+3).map(p=>{const offset=products.indexOf(p)-active;return <motion.button key={p.id} type="button" className="pm-rail-piece" data-active={offset===0} initial={false} animate={{x:offset*86+"%",scale:offset===0?1:.78,rotate:reduce?0:swingFrames(tilt).map(angle=>angle+offset*3),opacity:Math.abs(offset)>1?.48:1}} transition={reduce?{duration:0}:{type:"spring",stiffness:170,damping:22,rotate:{duration:1.5,ease:"linear"}}} aria-label={p.name} tabIndex={offset===0?0:-1} onClick={()=>offset===0?open(p.id):move(offset)}><span className="pm-hanger" aria-hidden="true"/><ProductImage sources={productPhotoSources(p)} alt={p.name} eager={offset===0}/></motion.button>})}
 </div><div className="pm-rail-controls"><button type="button" aria-label="Peça anterior" disabled={active===0} onClick={()=>{setTilt(0);move(-1);}}><ChevronLeft/></button><div aria-live="polite"><strong>{products[active]?.name}</strong><small>{active+1} / {products.length}</small></div><button type="button" aria-label="Próxima peça" disabled={active===products.length-1} onClick={()=>{setTilt(0);move(1);}}><ChevronRight/></button></div></section>;
}
