import {useEffect,useState,type ReactNode} from "react";
import {money} from "../../lib/brand";
import {ArrowUpRight,Inbox} from "lucide-react";
import "./dashboard.css";
export function PageHeading({eyebrow,title,description,actions}:{eyebrow?:string;title:string;description?:string;actions?:ReactNode}){
 return <header className="kd-heading"><div>{eyebrow&&<span className="kd-eyebrow">{eyebrow}</span>}<h1>{title}</h1>{description&&<p>{description}</p>}</div>{actions&&<div className="kd-actions">{actions}</div>}</header>;
}
export function AnimatedNumber({value,currency=false}:{value:number;currency?:boolean}){
 const [shown,setShown]=useState(value);
 useEffect(()=>{if(matchMedia("(prefers-reduced-motion: reduce)").matches||!Number.isFinite(value)){setShown(value);return;}let id=0;const start=performance.now();const tick=(now:number)=>{const p=Math.min(1,(now-start)/850);setShown(Math.round(value*(1-Math.pow(1-p,3))));if(p<1)id=requestAnimationFrame(tick);};id=requestAnimationFrame(tick);return()=>cancelAnimationFrame(id);},[value]);
 const format=(n:number)=>currency?money(n):n.toLocaleString("pt-BR");
 return <><span className="sr-only">{format(value)}</span><span aria-hidden="true">{format(shown)}</span></>;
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
