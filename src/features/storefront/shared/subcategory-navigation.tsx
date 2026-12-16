import type { Catalog } from "../../../lib/catalog";
import "./subcategory-navigation.css";

export const subcategoryKey=(id:string)=>"~sub:"+id;
export function categoryTitle(catalog:Catalog,key:string){
 const selected=catalog.subcategories?.find(item=>subcategoryKey(item.id)===key);
 return selected?selected.name:key.startsWith("~sub:")?"Subcategoria":key;
}
export function SubcategoryNavigation({catalog,category,onSelect}:{catalog:Catalog;category:string;onSelect:(name:string)=>void}){
 if(!category)return null;
 const selected=catalog.subcategories?.find(item=>subcategoryKey(item.id)===category);
 const parent=selected?.category??category;
 const children=(catalog.subcategories??[]).filter(item=>item.category===parent);
 if(!children.length)return null;
 return <nav className="shop-subcategories" aria-label={"Subcategorias de "+parent}>
  <label><span>Subcategoria</span><select aria-label={"Filtrar subcategorias de "+parent} value={selected?category:parent} onChange={event=>onSelect(event.target.value)}>
   <option value={parent}>Todos em {parent}</option>
   {children.map(item=><option key={item.id} value={subcategoryKey(item.id)}>{item.name}</option>)}
  </select></label>
 </nav>;
}
