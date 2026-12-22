// Motion and gesture mechanics adapted from STILLFORM (MIT).
import {useCallback,useEffect,useLayoutEffect,useRef,useState,type PointerEvent} from "react";
import {ASPECT,REST,advanceRail,clamp,emptySim,footprint,measureRail,railTargets} from "./rail-simulation";
import {railProfile} from "./rail-media";
export function useRail(count:number) {
 const stage=useRef<HTMLDivElement>(null);
 const slots=useRef<(HTMLButtonElement|null)[]>([]);
 const sim=useRef(emptySim());
 const [size,setSize]=useState({width:0,h:300,carousel:false});
 const [active,setActive]=useState(Math.max(0,Math.min(2,count-1)));
 const [reduced,setReduced]=useState(false);
 const live=useRef({count,size,active,reduced});
 live.current={count,size,active,reduced};
 const pointer=useRef({id:-1,index:-1,x:0,y:0,lastX:0,lastT:0,v:0,moved:false});
 const paint=useCallback((i:number)=>{
  const s=sim.current,slot=slots.current[i];if(!slot)return;
  slot.style.transform=`translate3d(${(s.x[i]-live.current.size.h*ASPECT/2).toFixed(2)}px,0,0)`;
  slot.style.setProperty("--rail-turn",`${s.turn[i]}deg`);
  slot.style.setProperty("--rail-profile",String(railProfile(s.turn[i],REST)));
  slot.style.setProperty("--rail-swing",`${s.swing[i]}deg`);
  slot.style.setProperty("--rail-drape",`${clamp(-s.vswing[i]*.018,-5,5)}deg`);
  slot.style.setProperty("--rail-tag",`${-12+s.tag[i]}deg`);
 },[]);
 const kick=useCallback(()=>{
  const s=sim.current;
  if(live.current.reduced){
   cancelAnimationFrame(s.raf);s.raf=0;s.last=0;
   for(let i=0;i<live.current.count;i++){s.x[i]=s.tx[i];s.turn[i]=s.tturn[i];s.vx[i]=s.vturn[i]=s.swing[i]=s.vswing[i]=s.tag[i]=s.vtag[i]=0;paint(i);}return;
  }
  if(s.raf)return;
  s.last=0;
  const step=(now:number)=>{
   const {count,size}=live.current;
   const busy=advanceRail(s,now,count,size);
   for(let i=0;i<count;i++)paint(i);
   if(busy)s.raf=requestAnimationFrame(step);
   else {s.raf=0;s.last=0;for(let i=0;i<count;i++){s.x[i]=s.tx[i];s.turn[i]=s.tturn[i];s.swing[i]=s.vswing[i]=s.tag[i]=s.vtag[i]=0;paint(i);}}
  };
  s.raf=requestAnimationFrame(step);
 },[paint]);
 const impulse=useCallback((i:number,amount:number)=>{
  if(live.current.reduced||i<0||i>=live.current.count)return;
  sim.current.vswing[i]=(sim.current.vswing[i]??0)+amount;kick();
 },[kick]);
 const choose=(i:number)=>{
  if(i===active||i<0||i>=count)return;
  impulse(i-1,-30);impulse(i+1,30);setActive(i);
 };
 useEffect(()=>{
  const media=matchMedia("(prefers-reduced-motion: reduce)");
  const update=()=>setReduced(media.matches);update();media.addEventListener("change",update);
  return ()=>media.removeEventListener("change",update);
 },[]);
 useLayoutEffect(()=>{
  const el=stage.current;if(!el)return;
  const measure=()=>{const next=measureRail(el.clientWidth,count,Math.min(610,Math.max(320,innerHeight*.64)));setSize(old=>old.width===next.width&&old.h===next.h&&old.carousel===next.carousel?old:next);};
  measure();const observer=new ResizeObserver(measure);observer.observe(el);window.addEventListener("resize",measure);
  return ()=>{observer.disconnect();window.removeEventListener("resize",measure);};
 },[count]);
 useLayoutEffect(()=>{
  if(!size.width||!count)return;
  const s=sim.current,xs=railTargets(count,size.h,size.width,size.carousel,active);
  const fresh=s.x.length!==count;
  for(let i=0;i<count;i++){
   s.tx[i]=xs[i];s.tturn[i]=i===active?0:REST;
   if(fresh||reduced){s.x[i]=xs[i];s.vx[i]=s.vturn[i]=s.swing[i]=s.vswing[i]=s.tag[i]=s.vtag[i]=0;s.turn[i]=s.tturn[i];}
   paint(i);
  }
  s.x.length=count;kick();
 },[size,active,count,reduced,kick,paint]);
 useEffect(()=>{
  if(!size.width||reduced)return;
  const timers=Array.from({length:count},(_,i)=>setTimeout(()=>impulse(i,46-i*2.5),120+i*55));
  return ()=>timers.forEach(clearTimeout);
 },[size.width,count,reduced,impulse]);
 useEffect(()=>()=>{cancelAnimationFrame(sim.current.raf);sim.current.raf=0;},[]);
 function nearest(x:number){
  const local=x-(stage.current?.getBoundingClientRect().left??0),s=sim.current;
  let best=-1,distance=Infinity;
  for(let i=0;i<count;i++){const d=Math.abs(local-s.x[i]);if(d<distance&&d<footprint(size.h,s.turn[i])/2+4){best=i;distance=d;}}
  return best;
 }
 function down(e:PointerEvent<HTMLDivElement>){
  if(e.button!==0)return;
  pointer.current={id:e.pointerId,index:nearest(e.clientX),x:e.clientX,y:e.clientY,lastX:e.clientX,lastT:performance.now(),v:0,moved:false};
 }
 function move(e:PointerEvent<HTMLDivElement>){
  const p=pointer.current,s=sim.current;
  if(p.id!==e.pointerId){if(e.pointerType==="mouse"&&!size.carousel){const hit=nearest(e.clientX);if(hit>=0)choose(hit);}return;}
  const dx=e.clientX-p.x,dy=e.clientY-p.y,now=performance.now();
  if(!p.moved&&Math.abs(dx)>6&&Math.abs(dx)>Math.abs(dy)){
   p.moved=true;e.currentTarget.setPointerCapture(e.pointerId);
   if(!size.carousel&&p.index>=0){s.drag=p.index;s.grab=e.clientX-(stage.current?.getBoundingClientRect().left??0)-s.x[p.index];}
  }
  if(!p.moved)return;
  p.v=p.v*.6+(e.clientX-p.lastX)/Math.max(1,now-p.lastT)*.4;p.lastX=e.clientX;p.lastT=now;
  if(s.drag>=0){s.vx[s.drag]=p.v*1000;s.x[s.drag]=e.clientX-(stage.current?.getBoundingClientRect().left??0)-s.grab;s.free=now+900;}
  else if(size.carousel){const xs=railTargets(count,size.h,size.width,true,active);for(let i=0;i<count;i++)s.tx[i]=xs[i]+dx;}
  kick();
 }
 function finish(e:PointerEvent<HTMLDivElement>,cancelled=false){
  const p=pointer.current,s=sim.current;if(p.id!==e.pointerId)return;
  p.id=-1;if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);
  if(s.drag>=0){s.drag=-1;s.free=performance.now()+700;kick();return;}
  if(p.moved&&size.carousel){
   const dx=e.clientX-p.x,next=clamp(active+(!cancelled&&(Math.abs(dx)>40||Math.abs(p.v)>.45)?dx<0?1:-1:0),0,count-1);
   const xs=railTargets(count,size.h,size.width,true,next);for(let i=0;i<count;i++){s.tx[i]=xs[i];impulse(i,clamp(-p.v*22,-30,30));}
   choose(next);kick();
  }
 }
 return {stage,slots,size,active,reduced,choose,down,move,finish,pointer,impulse};
}

