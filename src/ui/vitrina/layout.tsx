import type {CSSProperties, ElementType, HTMLAttributes, ReactNode} from "react";
import {InlineStatus} from "./primitives";

type LayoutProps=HTMLAttributes<HTMLElement>&{children:ReactNode};
type Rhythm=1|2|3|4|5|6|8|12;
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
export function Alert({children,tone="info"}:{children:ReactNode;tone?:"info"|"success"|"warning"|"danger"}){
 return <InlineStatus tone={tone}>{children}</InlineStatus>;
}
