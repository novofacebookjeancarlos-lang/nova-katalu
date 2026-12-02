import type {ReactNode} from "react";
import {ArrowUpRight,Inbox} from "lucide-react";
import "./dashboard.css";
export function PageHeading({eyebrow,title,description,actions}:{eyebrow?:string;title:string;description?:string;actions?:ReactNode}){
 return <header className="kd-heading"><div>{eyebrow&&<span className="kd-eyebrow">{eyebrow}</span>}<h1>{title}</h1>{description&&<p>{description}</p>}</div>{actions&&<div className="kd-actions">{actions}</div>}</header>;
}
export function Metric({label,value,icon,detail,action}:{label:string;value:ReactNode;icon:ReactNode;detail?:string;action?:ReactNode}){
 return <div className="kd-metric"><div className="kd-metric-top"><span>{label}</span><span className="kd-metric-icon">{icon}</span></div><strong>{value}</strong><div className="kd-metric-bottom">{detail&&<small>{detail}</small>}{action&&<span className="kd-metric-link">{action}<ArrowUpRight size={14} aria-hidden="true"/></span>}</div></div>;
}
export function EmptyState({title,description,action}:{title:string;description?:string;action?:ReactNode}){
 return <div className="kd-empty"><span><Inbox size={23} aria-hidden="true"/></span><strong>{title}</strong>{description&&<p>{description}</p>}{action}</div>;
}
export function LoadingState({label}:{label:string}){
 return <div className="kd-loading" role="status" aria-label={label}><span/><div>{[0,1,2].map(x=><span key={x}/>)}</div><span/></div>;
}
