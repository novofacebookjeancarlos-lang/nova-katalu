import { ChevronDown } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import type { Catalog } from "../../../lib/catalog";
import { subcategoryKey } from "./subcategory-key";
import "./subcategory-navigation.css";

export { categoryTitle } from "./subcategory-key";

export function parentCategory(catalog:Catalog,category:string){
 return catalog.subcategories?.find(item=>subcategoryKey(item.id)===category)?.category??category;
}
export function hasSubcategories(catalog:Catalog,parent:string){
 return Boolean(catalog.subcategories?.some(item=>item.category===parent));
}
function entries(catalog:Catalog,parent:string){
 return [{key:parent,label:"Todos em "+parent},...(catalog.subcategories??[]).filter(item=>item.category===parent).map(item=>({key:subcategoryKey(item.id),label:item.name}))];
}
type CategoryProps={catalog:Catalog;category:string;onSelect:(name:string)=>void};

export function CategoryMenuArrow({catalog,category,parent,onSelect}:CategoryProps&{parent:string}){
 const trigger=useRef<HTMLButtonElement>(null);
 const panel=useRef<HTMLDivElement>(null);
 const [open,setOpen]=useState(false);
 const id=useId();
 const children=entries(catalog,parent);
 function close(restore=false){
  const menu=panel.current;
  if(menu?.matches(":popover-open"))menu.hidePopover();
  if(restore)trigger.current?.focus({preventScroll:true});
 }
 function position(){
  const button=trigger.current,menu=panel.current;
  if(!button||!menu?.matches(":popover-open"))return;
  const anchor=button.getBoundingClientRect(),size=menu.getBoundingClientRect();
  const gap=parseFloat(getComputedStyle(menu).getPropertyValue("--vt-space-2"))||8;
  const width=document.documentElement.clientWidth,height=document.documentElement.clientHeight;
  const left=Math.max(gap,Math.min(anchor.left,width-size.width-gap));
  const below=anchor.bottom+gap,above=anchor.top-gap-size.height;
  const top=Math.max(gap,Math.min(below+size.height<=height-gap?below:above,height-size.height-gap));
  const scale=menu.offsetWidth?size.width/menu.offsetWidth:1;
  menu.style.left=left/scale+"px";
  menu.style.top=top/scale+"px";
 }
 useEffect(()=>{
  if(!open)return;
  const dismiss=(event:Event)=>{if(!event.composedPath().includes(panel.current!))close();};
  window.addEventListener("scroll",dismiss,true);window.addEventListener("resize",dismiss);
  return()=>{window.removeEventListener("scroll",dismiss,true);window.removeEventListener("resize",dismiss);};
 },[open]);
 useEffect(()=>{close();},[category,parent]);
 if(children.length<=1)return null;
 return <span className="shop-category-disclosure">
  <button className="shop-category-arrow" type="button" ref={trigger} aria-label={"Subcategorias de "+parent} aria-expanded={open} aria-controls={id} onClick={event=>{
   const menu=panel.current;if(!menu)return;
   if(menu.matches(":popover-open")){close(true);return;}
   menu.showPopover();position();setOpen(true);
   if(event.detail===0)(menu.querySelector<HTMLButtonElement>('[aria-current="true"]')??menu.querySelector<HTMLButtonElement>("button"))?.focus({preventScroll:true});
  }}><ChevronDown aria-hidden="true" size={16}/></button>
  <div className="shop-category-popover" ref={panel} id={id} popover="auto" role="group" aria-label={"Subcategorias de "+parent} onToggle={()=>setOpen(panel.current?.matches(":popover-open")??false)} onKeyDown={event=>{if(event.key==="Escape"){event.preventDefault();event.stopPropagation();close(true);}}}>
   {children.map(item=><button type="button" key={item.key} aria-current={category===item.key?"true":undefined} onClick={()=>{close(true);onSelect(item.key);}}>{item.label}</button>)}
  </div>
 </span>;
}

export function SubcategoryNavigation({catalog,category,onSelect}:CategoryProps){
 if(!category)return null;
 const parent=parentCategory(catalog,category);
 if(!hasSubcategories(catalog,parent))return null;
 const [all,...children]=entries(catalog,parent);
 return <nav className="shop-subcategories" aria-label={"Subcategorias de "+parent}>
  <div className="shop-subcategory-items">
   <span className="shop-subcategory-all"><button type="button" aria-pressed={category===all.key} onClick={()=>onSelect(all.key)}>{all.label}</button><CategoryMenuArrow catalog={catalog} category={category} parent={parent} onSelect={onSelect}/></span>
   {children.map(item=><button type="button" key={item.key} aria-pressed={category===item.key} onClick={()=>onSelect(item.key)}>{item.label}</button>)}
  </div>
 </nav>;
}
