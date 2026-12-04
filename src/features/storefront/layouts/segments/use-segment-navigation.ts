import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import type { Catalog } from "../../../../lib/catalog";
import { resolveStorefront } from "../../config/resolve";
import { useStorefrontCategory } from "../../shared/category-navigation";
import type { Segment } from "./products";

/** Navigation, filtering and preview state; no layout or stock mutation. */
export function useSegmentNavigation(catalog:Catalog, productId?:string, preview?:boolean) {
  const navigate=useNavigate();
  const {slug}=catalog;
  const [query,setQuery]=useState("");
  const [size,setSize]=useState("");
  const [favorites,setFavorites]=useState<string[]>([]);
  const [onlyFavorites,setOnlyFavorites]=useState(false);
  const [previewProduct,setPreviewProduct]=useState<string>();
  const [notice,setNotice]=useState("");
  const [category,setCategory]=useStorefrontCategory(slug,preview);
  const model=resolveStorefront(catalog,query,category);
  const segment=(model.layoutId==="fitness"?"geral":model.layoutId) as Segment;
  const currentId=preview?previewProduct:productId;
  const sizes=segment==="sneakers"?
    [...new Set(model.products.flatMap(p=>p.variants.filter(v=>v.stock>0).map(v=>v.label)))].filter(s=>/^\d{2}$/.test(s)).sort():[];
  const results=model.results.filter(p=>(!onlyFavorites||favorites.includes(p.id))&&
    (!size||p.variants.some(v=>v.label===size&&v.stock>0)));
  const browsing=!!query||!!category||!!size||onlyFavorites;
  const enabled=(id:"banner"|"categories"|"products")=>!model.sectionOrder||model.sectionOrder.includes(id);
  function backToListing(){
    if(preview)setPreviewProduct(undefined);
    else if(currentId)void navigate({to:"/loja/$slug",params:{slug}});
  }
  function chooseCategory(name:string){
    setCategory(name);setOnlyFavorites(false);setSize("");setPreviewProduct(undefined);
  }
  function toggle(id:string){
    setFavorites(old=>old.includes(id)?old.filter(x=>x!==id):[...old,id]);
  }
  return {model,segment,currentId,query,setQuery,size,setSize,favorites,onlyFavorites,
    setOnlyFavorites,previewProduct,setPreviewProduct,notice,setNotice,category,
    setCategory,sizes,results,browsing,enabled,backToListing,chooseCategory,toggle};
}
