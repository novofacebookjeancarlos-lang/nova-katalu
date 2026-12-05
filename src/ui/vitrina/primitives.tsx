import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";
import { AlertCircle, CheckCircle2, Info, LoaderCircle } from "lucide-react";
import "./primitives.css";

type ButtonVariant="primary"|"secondary"|"danger";
export function ActionButton({variant="primary",busy=false,children,...props}:ButtonHTMLAttributes<HTMLButtonElement>&{variant?:ButtonVariant;busy?:boolean}){
 return <button {...props} className={["vt-button",props.className].filter(Boolean).join(" ")} data-variant={variant} disabled={busy||props.disabled} aria-busy={busy||undefined}>
  {busy?<LoaderCircle size={16} className="vt-button-spinner" aria-hidden="true"/>:null}{children}
 </button>;
}
export function Panel({title,description,actions,children,className=""}:{title?:string;description?:string;actions?:ReactNode;children:ReactNode;className?:string}){
 return <section className={["vt-card",className].filter(Boolean).join(" ")}>{title&&<header className="vt-card-header"><div><h2>{title}</h2>{description&&<p>{description}</p>}</div>{actions}</header>}{children}</section>;
}
export function Field({label,hint,error,children}:{label:string;hint?:string;error?:string;children:ReactNode}){
 return <label className="vt-field">{label}{children}{hint&&<small>{hint}</small>}{error&&<span role="alert">{error}</span>}</label>;
}
export function TextInput(props:InputHTMLAttributes<HTMLInputElement>){return <input {...props} />}
export function TextArea(props:TextareaHTMLAttributes<HTMLTextAreaElement>){return <textarea {...props} />}
export function SelectInput(props:SelectHTMLAttributes<HTMLSelectElement>){return <select {...props}/>}
export function InlineStatus({tone="info",children}:{tone?:"info"|"success"|"warning"|"danger";children:ReactNode}){
 const Icon=tone==="success"?CheckCircle2:tone==="danger"||tone==="warning"?AlertCircle:Info;
 return <div className="vt-inline-status" data-tone={tone} role={tone==="danger"?"alert":"status"}><Icon size={17} aria-hidden="true"/>{children}</div>;
}
export function StatusBadge({tone="neutral",children}:{tone?:"neutral"|"success"|"warning"|"danger";children:ReactNode}){
 return <span className="vt-badge" data-tone={tone}>{children}</span>;
}
export function DataTable({children,label}:{children:ReactNode;label:string}){
 return <div className="vt-table-scroll" role="region" tabIndex={0} aria-label={label}><table className="vt-data-table">{children}</table></div>;
}
export function EmptyMessage({title,description,action}:{title:string;description?:string;action?:ReactNode}){
 return <div className="vt-empty"><strong>{title}</strong>{description&&<p>{description}</p>}{action}</div>;
}
