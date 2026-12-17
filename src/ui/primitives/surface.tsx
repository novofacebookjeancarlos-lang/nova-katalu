import { useEffect, type ReactNode } from "react";
import { CheckCircle2, AlertCircle, AlertTriangle, Info, Inbox } from "lucide-react";
export type Tone="neutral"|"success"|"warning"|"danger"|"info";
const icons={neutral:Info,success:CheckCircle2,warning:AlertTriangle,danger:AlertCircle,info:Info};
export function Card({children,title,description,density="normal"}:{children:ReactNode;title?:string;description?:string;density?:"normal"|"compact"}){
  return <section className="ui-card" data-density={density}>{title&&<h2 className="ui-card-title">{title}</h2>}{description&&<p className="ui-muted">{description}</p>}{children}</section>;
}
export function Badge({children,tone="neutral"}:{children:ReactNode;tone?:Tone}){
  return <span className="ui-badge" data-tone={tone}>{children}</span>;
}
export function Notice({title,children,tone="info",announce=false}:{title:string;children?:ReactNode;tone?:Tone;announce?:boolean}){
  const Icon=icons[tone];
  return <div className="ui-notice" data-tone={tone} role={announce?(tone==="danger"?"alert":"status"):undefined}>
    <Icon className="ui-notice-icon" aria-hidden="true"/><div className="ui-notice-body"><strong>{title}</strong>{children&&<div>{children}</div>}</div>
  </div>;
}
export function Notification({children}:{children:ReactNode}){return <div className="ui-notification" aria-live="polite">{children}</div>;}
export function Skeleton({label="Carregando"}:{label?:string}){return <div className="ui-skeleton-group" role="status"><span className="ui-sr-only">{label}</span>{[0,1,2].map(n=><span key={n} className="ui-skeleton" aria-hidden="true"/>)}</div>;}
export function State({kind,title,description,action}:{kind:"empty"|"error"|"success";title:string;description:string;action?:ReactNode}){
  const Icon=kind==="empty"?Inbox:kind==="error"?AlertCircle:CheckCircle2;
  return <div className="ui-state" data-kind={kind}><Icon className="ui-state-icon" aria-hidden="true"/><strong className="ui-state-title">{title}</strong><p>{description}</p>{action}</div>;
}
export function Loading({label="Carregando"}:{label?:string}){return <span className="ui-loading" role="status" aria-label={label}/>;}

export function InlineNotice({tone="info",children}:{tone?:"info"|"success"|"warning"|"danger";children:ReactNode}){const Icon=icons[tone];return <div className="ui-notice" data-tone={tone} role={tone==="danger"?"alert":"status"}><Icon className="ui-notice-icon" aria-hidden="true"/><div className="ui-notice-body">{children}</div></div>;}

/** Inline feedback: presentation stays here; the application supplies its existing notification queue. */
export function ActionFeedback({message,kind,notify,className}:{message:string;kind:"success"|"error"|"info";notify:(kind:"success"|"error"|"info",message:string)=>void;className?:"ui-field-error"|"ui-muted"}){
 useEffect(()=>{if(message)notify(kind,message);},[message,kind,notify]);
 return message?<p className={className??(kind==="error"?"ui-field-error":"ui-muted")} data-error={kind==="error"} role={kind==="error"?"alert":"status"}>{message}</p>:null;
}
