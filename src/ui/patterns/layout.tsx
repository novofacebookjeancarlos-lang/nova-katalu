import type { ReactNode, InputHTMLAttributes } from "react";
import { Button } from "../primitives/button";
import { Search } from "lucide-react";
import { Input } from "../primitives/form";
export function PageHeader({title,description,action}:{title:string;description?:string;action?:ReactNode}){
  return <header className="pt-page-header"><div className="pt-page-copy"><h1 className="pt-page-title">{title}</h1>{description&&<p>{description}</p>}</div>{action&&<div className="pt-page-action">{action}</div>}</header>;
}
export function SearchField({label,...props}:InputHTMLAttributes<HTMLInputElement>&{label:string}){
  return <label className="pt-search"><Search className="pt-search-icon" aria-hidden="true"/><span className="ui-sr-only">{label}</span><Input {...props} type="search"/></label>;
}
export function FilterBar({children}:{children:ReactNode}){return <div className="pt-filter-bar">{children}</div>;}
export function Stack({children}:{children:ReactNode}){return <div className="pt-stack">{children}</div>;}

export type Destination={id:string;label:string;icon:ReactNode};
export function Navigation({items,active,onChange,label}:{items:readonly Destination[];active:string;onChange:(id:string)=>void;label:string}){
  return <nav className="pt-navigation" aria-label={label}>{items.map(item=><Button key={item.id} aria-current={item.id===active?"page":undefined} className="pt-nav-item" onClick={()=>onChange(item.id)}>{item.icon}<span className="pt-nav-label">{item.label}</span></Button>)}</nav>;
}
