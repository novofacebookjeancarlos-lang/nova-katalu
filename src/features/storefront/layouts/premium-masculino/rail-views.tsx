import {useRef,useState,type PointerEvent,type Ref} from "react";
import {ProductImage} from "./photo";

type View={src:string;label:string};
const clamp=(value:number,max:number)=>Math.min(max,Math.max(0,value));

export function RailViews({views,name,reduced,figureRef}:{views:View[];name:string;reduced:boolean;figureRef:Ref<HTMLDivElement>}) {
 const [index,setIndex]=useState(0),[position,setPosition]=useState(0),[dragging,setDragging]=useState(false);
 const pointer=useRef<{id:number;x:number;y:number}|null>(null);
 const current=views[index];
 const select=(next:number)=>{const i=clamp(next,views.length-1);setIndex(i);setPosition(i);};
 function down(e:PointerEvent<HTMLDivElement>){
  if(e.button!==0||views.length<2)return;
  pointer.current={id:e.pointerId,x:e.clientX,y:e.clientY};
 }
 function move(e:PointerEvent<HTMLDivElement>){
  const p=pointer.current;if(!p||p.id!==e.pointerId)return;
  const dx=e.clientX-p.x,dy=e.clientY-p.y;
  if(!dragging&&Math.abs(dx)>8&&Math.abs(dx)>Math.abs(dy)){
   e.currentTarget.setPointerCapture(e.pointerId);setDragging(true);
  }
  if(dragging||e.currentTarget.hasPointerCapture(e.pointerId))setPosition(clamp(index+Math.max(-1,Math.min(1,-dx/140)),views.length-1));
 }
 function finish(e:PointerEvent<HTMLDivElement>,cancelled=false){
  const p=pointer.current;if(!p||p.id!==e.pointerId)return;
  pointer.current=null;setDragging(false);
  const dx=e.clientX-p.x,dy=e.clientY-p.y;
  select(!cancelled&&Math.abs(dx)>42&&Math.abs(dx)>Math.abs(dy)?index+(dx<0?1:-1):index);
 }
 return <>
  <div ref={figureRef} className="pm-inspect-spin" data-dragging={dragging} data-reduced={reduced}
   onPointerDown={down} onPointerMove={move} onPointerUp={finishEvent=>finish(finishEvent)} onPointerCancel={e=>finish(e,true)} onLostPointerCapture={e=>finish(e,true)}>
   {views.length?views.map((v,i)=>{
    const weight=Math.max(0,1-Math.abs(position-i));
    return <div className="pm-inspect-face" key={v.src} aria-hidden={i!==index} style={{opacity:weight,transform:reduced?"none":`scaleX(${0.90+weight*0.10})`}}>
     <ProductImage src={v.src} alt={i===index?name+" — "+v.label:""} eager={i===0||Math.abs(index-i)<=1}/>
    </div>;
   }):<ProductImage alt={name}/>}
  </div>
  {current&&views.length>1&&<div className="pm-inspect-views" role="group" aria-label="Vistas da peça">
   {views.map((v,i)=><button type="button" key={v.src} aria-pressed={i===index} onClick={()=>select(i)}>{v.label}</button>)}
  </div>}
 </>;
}
