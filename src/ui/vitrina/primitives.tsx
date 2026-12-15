import { cloneElement, isValidElement, useId, useRef, useState } from "react";
import type { AriaAttributes, ButtonHTMLAttributes, CSSProperties, HTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";
import { AlertCircle, CheckCircle2, Info, LoaderCircle } from "lucide-react";

type ButtonVariant="primary"|"secondary"|"danger";
type ButtonFeedback={busyLabel:string;successLabel?:string;confirmed?:boolean;errorLabel?:string;failed?:boolean};
type ActionButtonProps=ButtonHTMLAttributes<HTMLButtonElement>&{variant?:ButtonVariant;busy?:boolean;feedback?:ButtonFeedback};
function ActionContent({children,busy,feedback}:{children:ReactNode;busy:boolean;feedback:ButtonFeedback}){
 const state=busy?"busy":feedback.confirmed&&feedback.successLabel?"success":feedback.failed&&feedback.errorLabel?"error":"idle";
 const labels=[["idle",children],["busy",<><LoaderCircle size={16} data-vt-action-spinner aria-hidden="true"/>{feedback.busyLabel}</>],...(feedback.successLabel?[["success",<><CheckCircle2 size={16} data-vt-action-confirm aria-hidden="true"/>{feedback.successLabel}</>]]:[]),...(feedback.errorLabel?[["error",<><AlertCircle size={16} aria-hidden="true"/>{feedback.errorLabel}</>]]:[])] as [string,ReactNode][];
 return <span data-vt-action-content>{labels.map(([key,label])=><span key={key} data-vt-action-slot={key} data-visible={key===state} aria-hidden={key!==state||undefined}>{label}</span>)}</span>;
}
/** Track explicit edits, not server normalization or object key ordering. */
export function useActionRevision(){
 const [revision,setRevision]=useState(0);
 return {revision:String(revision),markEdited:()=>setRevision(value=>value+1)};
}
/** Guard the whole operation, including multiple submit buttons and Enter. */
export function useActionLock(){
 const active=useRef(false);
 return {acquire(){if(active.current)return false;active.current=true;return true;},release(){active.current=false;}};
}
export function ActionButton({variant="primary",busy:busyProp,feedback,children,...props}:ActionButtonProps){
 const busy=busyProp??false;
 const state=busy?"busy":feedback?.confirmed&&feedback.successLabel?"success":feedback?.failed&&feedback.errorLabel?"error":"idle";
 return <button {...props} className={["vt-button",props.className].filter(Boolean).join(" ")} data-vt-action="" data-variant={variant} data-state={state} disabled={busy||props.disabled} aria-busy={busy||undefined}>
  {feedback?<ActionContent busy={busy} feedback={feedback}>{children}</ActionContent>:<>{busyProp!==undefined&&<LoaderCircle size={16} data-vt-default-spinner="" aria-hidden="true"/>}{children}</>}
 </button>;
}
export function Panel({title,description,actions,children,className=""}:{title?:string;description?:string;actions?:ReactNode;children:ReactNode;className?:string}){
 return <section className={["vt-card","vt-panel",className].filter(Boolean).join(" ")}>{title&&<header className="vt-card-header"><div><h2>{title}</h2>{description&&<p>{description}</p>}</div>{actions}</header>}{children}</section>;
}
export function Field({label,hint,error,children}:{label:string;hint?:string;error?:string;children:ReactNode}){
 const fieldId=useId();
 const labelId=fieldId+"-label",hintId=fieldId+"-hint",errorId=fieldId+"-error";
 const child=isValidElement<AriaAttributes&{id?:string}>(children)?children:null;
 const inputId=child?(child.props.id??fieldId):undefined;
 const descriptions=[...new Set([...(child?.props["aria-describedby"]??"").split(/\s+/).filter(Boolean),...(hint?[hintId]:[]),...(error?[errorId]:[])])].join(" ");
 const control=child?cloneElement(child,{
  key:child.key??"field-control",
  id:inputId,
  "aria-labelledby":child.props["aria-labelledby"]??(child.props["aria-label"]?undefined:labelId),
  "aria-describedby":descriptions||undefined,
  "aria-invalid":error?true:child.props["aria-invalid"],
 }):children;
 return <label className="vt-field" htmlFor={inputId}><span id={labelId}>{label}</span>{control}{hint&&<small id={hintId}>{hint}</small>}{error&&<span id={errorId} role="alert">{error}</span>}</label>;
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
/** Empty-result copy is not a document section; do not invent a heading level. */
export function EmptyMessage({title,description,action,icon,className="vt-empty"}:{title:string;description?:string;action?:ReactNode;icon?:ReactNode;className?:string}){
 return <div className={className}>{icon}<strong>{title}</strong>{description&&<p>{description}</p>}{action}</div>;
}


type LayoutProps=HTMLAttributes<HTMLElement>&{children:ReactNode};
type Rhythm=1|2|3|4|6|8|12;
const space=(n:Rhythm)=>`var(--vt-space-${n})`;
function join(base:string,custom?:string){return [base,custom].filter(Boolean).join(" ");}
export function PageShell({children,className="",...props}:LayoutProps){
 return <main {...props} className={join("vt-page-shell",className)}>{children}</main>;
}
export function Section({title,description,actions,children,className="",...props}:LayoutProps&{title:string;description?:string;actions?:ReactNode}){
 return <section {...props} className={join("vt-section",className)}>
  <header className="vt-section-heading"><div className="vt-stack" style={{gap:space(1)}}><h2>{title}</h2>{description&&<p>{description}</p>}</div>{actions}</header>
  {children}
 </section>;
}
export function Stack({children,gap=4,className="",style,...props}:LayoutProps&{gap?:Rhythm}){
 return <div {...props} className={join("vt-stack",className)} style={{...style,"--vt-layout-gap":space(gap)} as CSSProperties}>{children}</div>;
}
export function Cluster({children,gap=2,className="",style,...props}:LayoutProps&{gap?:Rhythm}){
 return <div {...props} className={join("vt-cluster",className)} style={{...style,"--vt-layout-gap":space(gap)} as CSSProperties}>{children}</div>;
}
export function Card({children,className="",...props}:LayoutProps){
 return <article {...props} className={join("vt-card",className)}>{children}</article>;
}
export function ActionBar({children,className="",...props}:LayoutProps){
 return <div {...props} className={join("vt-action-bar",className)}>{children}</div>;
}
export function StatGrid({children,className="",...props}:LayoutProps){
 return <div {...props} className={join("vt-stat-grid",className)}>{children}</div>;
}
/** Reuses InlineStatus's single decorative icon; never pass another status icon. */
export const Alert=InlineStatus;
