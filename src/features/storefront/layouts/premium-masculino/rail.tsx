import {useState} from "react";
import {ArrowUpRight,ChevronLeft,ChevronRight} from "lucide-react";
import type {Product} from "../../../../lib/catalog";
import type {StorefrontSettings} from "../../config/defaults";
import {productPhotoSources} from "../../../../lib/product-photo";
import {ProductImage} from "./photo";
import {Price} from "./detail";
import {ASPECT} from "./rail-simulation";
import {useRail} from "./use-rail";
import {RailInspect} from "./rail-inspect";
export function ProductRail({products,pricing,open,heading,collectionId}:{products:Product[];pricing?:StorefrontSettings;open:(id:string)=>void;heading:string;collectionId:string}){
 const rail=useRail(products.length),[inspection,setInspection]=useState<number|null>(null);
 const active=rail.active,selected=products[active];
 if(!selected)return null;
 const inspect=(i:number)=>{rail.choose(i);setInspection(i);};
 const close=()=>{const i=inspection;setInspection(null);if(i!==null){rail.impulse(i,44);requestAnimationFrame(()=>rail.slots.current[i]?.focus({preventScroll:true}));}};
 return <section className="pm-rail" aria-label="Explore as peças">
 <div className="pm-rail-top"><span>Explore a coleção</span><span>{products.length} peças na arara</span></div>
 <div ref={rail.stage} className="pm-rail-stage" data-ready={rail.size.width>0} data-mode={rail.size.carousel?"carousel":"rail"} style={{height:rail.size.h+58}} onPointerDown={e=>{if(e.pointerType==="mouse")e.preventDefault();rail.down(e);}} onPointerMove={rail.move} onPointerUp={e=>{const p=rail.pointer.current;const hit=p.id===e.pointerId&&!p.moved?p.index:-1;rail.finish(e);if(hit>=0){if(hit===active)inspect(hit);else rail.choose(hit);}}} onPointerCancel={e=>rail.finish(e,true)} onPointerLeave={e=>{if(rail.pointer.current.id===e.pointerId&&!e.currentTarget.hasPointerCapture(e.pointerId))rail.finish(e,true);}} onLostPointerCapture={e=>rail.finish(e,true)} onKeyDown={e=>{if(["ArrowLeft","ArrowRight","Home","End"].includes(e.key)){e.preventDefault();const i=e.key==="Home"?0:e.key==="End"?products.length-1:Math.max(0,Math.min(products.length-1,active+(e.key==="ArrowLeft"?-1:1)));rail.choose(i);rail.slots.current[i]?.focus({preventScroll:true});}}}>
 <div className="pm-metal-rail" aria-hidden="true"/>
 {products.map((p,i)=><button ref={node=>{rail.slots.current[i]=node;}} key={p.id} type="button" className="pm-rail-piece" data-active={i===active} data-garment={i} style={{width:rail.size.h*ASPECT,height:rail.size.h,visibility:inspection===i?"hidden":undefined,left:0,zIndex:i===active?30:10+i}} tabIndex={i===active?0:-1} aria-label={p.name} onClick={e=>{if(e.detail===0)inspect(i);}}>
 <span className="pm-rail-swing"><span className="pm-rail-turn"><span className="pm-hanger" aria-hidden="true"/><span className="pm-rail-cloth"><ProductImage sources={productPhotoSources(p)} alt="" eager/></span></span></span>
 </button>)}
 </div>
 <div className="pm-rail-bottom"><div className="pm-rail-title"><h1>{heading}</h1><a href={"#"+collectionId}>Ver coleção completa <ArrowUpRight size={16}/></a></div>
 <div className="pm-rail-caption"><div className="pm-caption-nav"><button type="button" disabled={active===0} aria-label="Peça anterior" onClick={()=>rail.choose(active-1)}><ChevronLeft size={20}/></button><span>{String(active+1).padStart(2,"0")} / {String(products.length).padStart(2,"0")}</span><button type="button" disabled={active===products.length-1} aria-label="Próxima peça" onClick={()=>rail.choose(active+1)}><ChevronRight size={20}/></button></div><div className="pm-caption-product" aria-live="polite"><strong>{selected.name}</strong><Price product={selected} settings={pricing}/></div><p>{selected.description}</p><button type="button" className="pm-rail-details" onClick={()=>inspect(active)}>Retirar da arara <ArrowUpRight size={16}/></button></div></div>
 {inspection!==null&&products[inspection]&&<RailInspect product={products[inspection]} pricing={pricing} reduced={rail.reduced} source={()=>rail.slots.current[inspection]?.getBoundingClientRect()??null} close={close} open={()=>open(products[inspection].id)}/>}
 </section>;
}
