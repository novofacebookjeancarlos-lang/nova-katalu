import {useState} from "react";
import {ActionButton} from "../../ui/vitrina/primitives";
import type {Category} from "./types";
import "./product-category-picker.css";
export function ProductCategoryPicker({categories,selected,change}:{categories:Category[];selected:string[];change:(value:string[])=>void}){
 const [query,setQuery]=useState("");
 const [expanded,setExpanded]=useState(false);
 const normalize=(value:string)=>value.normalize("NFD").replace(/\p{M}/gu,"").toLocaleLowerCase("pt-BR");
 const results=categories.filter(item=>normalize(item.name).includes(normalize(query.trim()))).sort((a,b)=>a.name.localeCompare(b.name,"pt-BR"));
 const active=categories.filter(item=>selected.includes(item.id));
 function toggle(id:string){change(selected.includes(id)?selected.filter(item=>item!==id):[...selected,id]);}
 return <div className="vt-product-category-picker">
  <div><strong>Categorias</strong><p>Escolha uma ou mais categorias para este produto.</p></div>
  {active.length>0?<div className="vt-product-category-tags">{active.map(item=><button type="button" className="vt-product-category-tag" key={item.id} aria-label={"Remover categoria "+item.name} onClick={()=>toggle(item.id)}>{item.name} <span aria-hidden="true">×</span></button>)}</div>:<p>Nenhuma categoria selecionada.</p>}
  <ActionButton type="button" variant="secondary" aria-expanded={expanded} onClick={()=>setExpanded(value=>!value)}>{expanded?"Fechar categorias":"Selecionar categorias"} · {active.length}</ActionButton>
  {expanded&&<div className="vt-product-category-options">
   <label>Buscar categorias<input type="search" value={query} placeholder="Nome da categoria" onChange={event=>setQuery(event.target.value)}/></label>
   <div className="vt-product-category-list" role="group" aria-label="Categorias disponíveis">
    {results.length?results.map(item=><label className="vt-option vt-product-category-option" key={item.id}><input type="checkbox" checked={selected.includes(item.id)} onChange={()=>toggle(item.id)}/>{item.name}</label>):<p>{categories.length?"Nenhuma categoria encontrada.":"Nenhuma categoria cadastrada."}</p>}
   </div>
  </div>}
 </div>;
}
