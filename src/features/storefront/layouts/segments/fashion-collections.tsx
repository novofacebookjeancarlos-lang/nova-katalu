import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Product } from "../../../../lib/catalog";
import { ResilientImage } from "./media";
import { categoryImageSources } from "../../shared/category-image-sources";

export function FashionCollections({categories,products,covers,onSelect,title="Explore as coleções"}:{categories:string[];products:Product[];covers?:Record<string,string>;onSelect:(category:string)=>void;title?:string}){
  const rail=useRef<HTMLDivElement>(null);
  const [edges,setEdges]=useState({left:false,right:false});
  useEffect(()=>{
    const el=rail.current;
    if(!el)return;
    const sync=()=>setEdges({left:el.scrollLeft>2,right:el.scrollLeft+el.clientWidth<el.scrollWidth-2});
    sync();
    el.addEventListener("scroll",sync,{passive:true});
    const observer=new ResizeObserver(sync);
    observer.observe(el);
    return ()=>{observer.disconnect();el.removeEventListener("scroll",sync);};
  },[categories.length]);
  function move(direction:number){
    const el=rail.current;
    if(!el)return;
    el.scrollBy({left:direction*Math.max(120,el.clientWidth*.72),behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});
  }
  return <section className="seg-categories fashion-collections" aria-label={title}>
    <div className="fashion-collections-heading"><h2>{title}</h2></div>
    <div className="fashion-collections-track">
      <div className="fashion-collections-rail" ref={rail}>
        {categories.map(name=>{
          const sources=categoryImageSources(products,name,covers?.[name]);
          return <button type="button" key={name} className="fashion-collection" aria-label={"Ver categoria "+name} onClick={()=>onSelect(name)}>
            <span className="fashion-collection-image"><ResilientImage sources={sources} alt="" loading="lazy" fallback={<span className="fashion-collection-initial">{name.charAt(0)}</span>}/></span>
            <span className="fashion-collection-name">{name}</span>
          </button>;
        })}
      </div>
      {edges.left&&<button type="button" className="fashion-collections-arrow previous" aria-label="Coleções anteriores" onClick={()=>move(-1)}><ChevronLeft size={20}/></button>}
      {edges.right&&<button type="button" className="fashion-collections-arrow next" aria-label="Próximas coleções" onClick={()=>move(1)}><ChevronRight size={20}/></button>}
    </div>
  </section>;
}
