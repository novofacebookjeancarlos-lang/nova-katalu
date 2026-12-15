import { useState } from "react";
import type { Product } from "../../../lib/catalog";
import { quantityDraft, quantityValue } from "../../../lib/numeric-input";
import { colorSwatch } from "../../../lib/variant-colors";
import { selectedFeedVariant } from "../../google-feed/feed-format";
import { fashionAxes, fashionValues } from "./variant-axes";

/** Headless selection: same stock/variant/quantity and media behavior for either view. */
export function useProductDetailState(product:Product,requested:string){
 const [id,setId]=useState(()=>selectedFeedVariant(requested,product.variants) ?? (product.variants.find(v=>v.stock>0) ?? product.variants[0])?.id);
 const [photo,setPhoto]=useState<string>();
 const [quantityInput,setQuantityInput]=useState("");
 const variant=product.variants.find(v=>v.id===id);
 const stock=variant?.stock??0;
 const quantity=quantityValue(quantityInput,Math.min(stock,999));
 const photos=[...new Set([...product.photos,...product.variants.flatMap(v=>v.photo?[v.photo]:[])])];
 const active=photo||variant?.photo||photos[0];
 const axes=fashionAxes(product.variants);
 const chosen=axes?.rows.find(row=>row.variant.id===id)?.attrs??{};
 const selectVariant=(next:string)=>{setId(next);setQuantityInput("");setPhoto(undefined);};
 const groups=axes?.keys.map(key=>{
  const preceding=axes.keys.slice(0,axes.keys.indexOf(key));
  const candidates=axes.rows.filter(row=>preceding.every(axis=>row.attrs[axis]===chosen[axis]));
  return {key,chosen:chosen[key],values:fashionValues(candidates,key).map(value=>{
   const matches=candidates.filter(row=>row.attrs[key]===value&&row.variant.stock>0);
   const next=matches.find(row=>axes.keys.every(axis=>axis===key||row.attrs[axis]===chosen[axis]))??matches[0];
   return {value,nextId:next?.variant.id,swatch:key==="Cor"?colorSwatch(value):undefined,selected:chosen[key]===value};
  })};
 });
 const changeQuantity=(delta:number)=>setQuantityInput(String(delta<0?Math.max(1,quantity+delta):Math.min(stock,999,quantity+delta)));
 const editQuantity=(value:string)=>setQuantityInput(quantityDraft(value,Math.min(stock,999),1));
 return {id,variant,stock,quantity,photos,active,setPhoto,selectVariant,groups,quantityInput,changeQuantity,editQuantity};
}
