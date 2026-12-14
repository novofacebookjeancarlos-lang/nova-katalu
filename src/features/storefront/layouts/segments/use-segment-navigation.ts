import type { PublicListingControls } from "../../shared/use-public-catalog-listing";
import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import type { Catalog } from "../../../../lib/catalog";
import { resolveStorefront } from "../../config/resolve";
import { useStorefrontCategory } from "../../shared/category-navigation";

/** Navigation, filtering and preview state; no layout or stock mutation. */
export function useSegmentNavigation(catalog:Catalog, productId?:string, preview?:boolean, listing?:PublicListingControls) {
  const navigate=useNavigate();
  const {slug}=catalog;
  const [localQuery,setLocalQuery]=useState("");
  const query=listing?.query??localQuery;
  const setQuery=listing?.setQuery??setLocalQuery;
  const [favorites,setFavorites]=useState<string[]>([]);
  const [onlyFavorites,setOnlyFavorites]=useState(false);
  const [previewProduct,setPreviewProduct]=useState<string>();
  const [notice,setNotice]=useState("");
  const [category,setCategory]=useStorefrontCategory(slug,preview);
  const setRemoteFavorites=listing?.setFavorites;
  const selectedFavorites=onlyFavorites?favorites:undefined;
  useEffect(()=>{
    setRemoteFavorites?.(selectedFavorites);
  },[selectedFavorites,setRemoteFavorites]);
  const model=resolveStorefront(catalog,listing&&!onlyFavorites?"":query,category);
  const currentId=preview?previewProduct:productId;
  const results=model.results.filter(p=>!onlyFavorites||favorites.includes(p.id));
  const browsing=!!query||!!category||onlyFavorites;
  const enabled=(id:"banner"|"categories"|"products")=>!model.sectionOrder||model.sectionOrder.includes(id);
  function backToListing(){
    if(preview)setPreviewProduct(undefined);
    else if(currentId)void navigate({to:"/loja/$slug",params:{slug}});
  }
  function chooseCategory(name:string){
    setCategory(name);setOnlyFavorites(false);setPreviewProduct(undefined);
  }
  function toggle(id:string){
    setFavorites(old=>old.includes(id)?old.filter(x=>x!==id):[...old,id]);
  }
  return {model,currentId,query,setQuery,favorites,onlyFavorites,
    setOnlyFavorites,previewProduct,setPreviewProduct,notice,setNotice,category,
    setCategory,results,browsing,enabled,backToListing,chooseCategory,toggle};
}
