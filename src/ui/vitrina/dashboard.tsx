import {useEffect,useRef,type ReactNode} from "react";
import {money} from "../../lib/brand";
import {interactionTiming} from "../../lib/interaction-timing";
import {ArrowUpRight,Inbox} from "lucide-react";
import "./dashboard.css";
export function PageHeading({eyebrow,title,description,actions}:{eyebrow?:string;title:string;description?:string;actions?:ReactNode}){
 return <header className="kd-heading"><div>{eyebrow&&<span className="kd-eyebrow">{eyebrow}</span>}<h1>{title}</h1>{description&&<p>{description}</p>}</div>{actions&&<div className="kd-actions">{actions}</div>}</header>;
}
export function AnimatedNumber({value,currency=false}:{value:number;currency?:boolean}){
 const ref=useRef<HTMLSpanElement>(null),shown=useRef(value);
 const format=(n:number)=>currency?money(n):n.toLocaleString("pt-BR");
 useEffect(()=>{
  const update=(n:number)=>{shown.current=n;if(ref.current)ref.current.textContent=currency?money(n):n.toLocaleString("pt-BR");};
  if(matchMedia("(prefers-reduced-motion: reduce)").matches||!Number.isFinite(value)){update(value);return;}
  const previous=shown.current;
  if(previous===value){update(value);return;}
  let id=0;const start=performance.now();
  const tick=(now:number)=>{const progress=Math.min(1,(now-start)/interactionTiming.expand);update(Math.round(previous+(value-previous)*(1-Math.pow(1-progress,3))));if(progress<1)id=requestAnimationFrame(tick);};
  id=requestAnimationFrame(tick);return()=>cancelAnimationFrame(id);
 },[value,currency]);
 return <><span className="sr-only">{format(value)}</span><span ref={ref} aria-hidden="true">{format(value)}</span></>;
}
export function Metric({label,value,icon,detail,action}:{label:string;value:ReactNode;icon:ReactNode;detail?:string;action?:ReactNode}){
 return <div className="kd-metric"><div className="kd-metric-top"><span>{label}</span><span className="kd-metric-icon">{icon}</span></div><strong>{typeof value==="number"?<AnimatedNumber value={value}/>:value}</strong><div className="kd-metric-bottom">{detail&&<small>{detail}</small>}{action&&<span className="kd-metric-link">{action}<ArrowUpRight size={14} aria-hidden="true"/></span>}</div></div>;
}
export function EmptyState({title,description,action}:{title:string;description?:string;action?:ReactNode}){
 return <div className="kd-empty"><span><Inbox size={23} aria-hidden="true"/></span><strong>{title}</strong>{description&&<p>{description}</p>}{action}</div>;
}
export function LoadingState({label}:{label:string}){
 return <div className="kd-loading" role="status" aria-label={label}><span/><div>{[0,1,2].map(x=><span key={x}/>)}</div><span/></div>;
}
