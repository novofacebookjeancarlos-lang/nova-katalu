import type { Catalog, Theme } from "../../lib/catalog";
import type { Category, MerchantProduct } from "./types";

export function previewCategoryProjection(products:MerchantProduct[],categories:Category[],theme:Theme):Pick<Catalog,"products"|"categoryPhotos"|"subcategories">{
 const parents=new Map(categories.map(item=>[item.id,item]));
 const visible=products.filter(product=>product.visible&&!product.archived_at).map(product=>{
  const parent=product.category_id?parents.get(product.category_id):undefined;
  return {...product,category:parent?.name??null,subcategory:parent?.subcategories?.find(item=>item.id===product.subcategory_id)?.name??null};
 });
 const eligible=new Set(visible.filter(product=>theme.settings?.showSoldOut!==false||product.variants.some(variant=>variant.stock>0)).map(product=>product.subcategory_id));
 return {products:visible,categoryPhotos:Object.fromEntries(categories.flatMap(item=>item.photo?[[item.name,item.photo] as const]:[])),subcategories:categories.flatMap(item=>(item.subcategories??[]).filter(sub=>eligible.has(sub.id)).map(sub=>({id:sub.id,name:sub.name,category:item.name})))};
}
