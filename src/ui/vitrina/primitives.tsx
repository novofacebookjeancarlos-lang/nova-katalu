import type { ButtonHTMLAttributes, CSSProperties, HTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";
import { AlertCircle, CheckCircle2, Info, LoaderCircle } from "lucide-react";

type ButtonVariant="primary"|"secondary"|"danger";
export function ActionButton({variant="primary",busy=false,confirmed=false,children,...props}:ButtonHTMLAttributes<HTMLButtonElement>&{variant?:ButtonVariant;busy?:boolean;confirmed?:boolean}){
 return <button {...props} className={["vt-button",props.className].filter(Boolean).join(" ")} data-vt-action="" data-variant={variant} data-state={busy?"busy":confirmed?"success":"idle"} disabled={busy||props.disabled} aria-busy={busy||undefined}>
  {busy?<LoaderCircle size={16} className="vt-button-spinner" aria-hidden="true"/>:confirmed?<CheckCircle2 size={16} data-vt-confirm-icon="" aria-hidden="true"/>:null}{children}
 </button>;
}
export function Panel({title,description,actions,children,className=""}:{title?:string;description?:string;actions?:ReactNode;children:ReactNode;className?:string}){
 return <section className={["vt-card","vt-panel",className].filter(Boolean).join(" ")}>{title&&<header className="vt-card-header"><div><h2>{title}</h2>{description&&<p>{description}</p>}</div>{actions}</header>}{children}</section>;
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
