import type { Catalog } from "../../../lib/catalog";
export const subcategoryKey=(id:string)=>"~sub:"+id;
export function categoryTitle(catalog:Catalog,key:string){
 const selected=catalog.subcategories?.find(item=>subcategoryKey(item.id)===key);
 return selected?selected.name:catalog.categories?.includes(key)?key:/^~sub:[0-9a-f-]{36}$/i.test(key)?"Subcategoria":key;
}
