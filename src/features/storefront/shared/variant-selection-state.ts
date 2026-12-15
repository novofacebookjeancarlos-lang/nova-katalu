import {variantUnitPrice} from "./display-price.ts";
import {useState} from "react";
import {quantityDraft} from "../../../lib/numeric-input";
import {money} from "../../../lib/brand";
import type {Product} from "../../../lib/catalog";
import {whatsappContact,productUrl} from "./contact";
import {boundedQuantity,selectedVariants,type AddVariants,type VariantSelection,maxBasketLines} from "./multi-variant";
export type VariantPickerProps={product:Product;onAddMany?:AddVariants;showPrice:boolean;phone?:string;slug?:string};
export function useVariantSelection({product,onAddMany,showPrice,phone,slug}:VariantPickerProps){
 const [drafts,setDrafts]=useState<Record<string,string>>({});
 const selection:VariantSelection=Object.fromEntries(Object.entries(drafts).map(([id,value])=>[id,Number(value)||0]));
 if(product.variants.length<2||(!onAddMany&&!whatsappContact(phone)))return null;
 const lines=selectedVariants(product,selection);
 const count=lines.reduce((n,line)=>n+line.quantity,0);
 const subtotal=lines.reduce((n,line)=>n+(line.unit??0)*line.quantity,0);
 const allPriced=lines.every(line=>line.unit!=null);
 const tooMany=lines.length>maxBasketLines;
 const update=(id:string,value:string|number,stock:number)=>setDrafts(current=>({...current,[id]:quantityDraft(String(value),stock)}));
 const inquiry=phone&&slug&&count&&!tooMany?whatsappContact(phone,[
   "Olá! Gostaria de comprar estas opções de "+product.name+":",
   ...lines.map(({variant,quantity,unit})=>quantity+" × "+variant.label+(showPrice&&unit!=null?" — "+money(unit*quantity):"")),
   ...(showPrice&&allPriced?["Subtotal: "+money(subtotal)]:[]),
   productUrl(slug,product.id),"Podemos combinar a compra?"
 ].join("\n")):undefined;

 const rows=product.variants.map(variant=>({variant,max:boundedQuantity(variant.stock,variant.stock),quantity:boundedQuantity(selection[variant.id]??0,variant.stock),unit:variantUnitPrice(product,variant),label:variant.label}));
 const submit=()=>{if(!onAddMany||!count||tooMany)return false;if(!onAddMany(Object.fromEntries(lines.map(line=>[line.variant.id,line.quantity]))))return false;setDrafts({});return true;};
 return {drafts,rows,lines,count,subtotal,allPriced,tooMany,update,inquiry,submit};
}
