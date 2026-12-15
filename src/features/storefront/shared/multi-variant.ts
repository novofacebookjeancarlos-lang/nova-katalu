import {variantUnitPrice} from "./display-price.ts";
import type { Product } from "../../../lib/catalog.ts";
export type VariantSelection = Readonly<Record<string,number>>;
export type AddVariants = (selection:VariantSelection)=>boolean;
export const maxBasketLines=50;
export const maxVariantQuantity=999;
export function boundedQuantity(value:unknown,stock:number){
 const amount=Number(value);
 return Number.isFinite(amount)?Math.min(Math.max(0,Math.floor(stock)),maxVariantQuantity,Math.max(0,Math.floor(amount))):0;
}
export function selectedVariants(product:Product,selection:VariantSelection){
 return product.variants.flatMap(variant=>{
   const quantity=boundedQuantity(selection[variant.id]??0,variant.stock);
   return quantity>0?[{variant,quantity,unit:variantUnitPrice(product,variant)}]:[];
 });
}
/** All or nothing. Server still verifies current stock, prices and store at checkout. */
export function appendVariants(products:readonly Product[],cart:VariantSelection,selection:VariantSelection):{ok:true;cart:Record<string,number>}|{ok:false;message:string}{
 const variants=new Map(products.flatMap(product=>product.variants.map(v=>[v.id,v] as const)));
 const next={...cart};
 const entries=Object.entries(selection);
 if(!entries.length)return {ok:false,message:"Selecione ao menos uma variação."};
 for(const [id,quantity] of entries){
   const variant=variants.get(id);
   if(!variant||!Number.isSafeInteger(quantity)||quantity<=0)return {ok:false,message:"Uma das variações não está disponível."};
   const total=(next[id]??0)+quantity;
   if(total>Math.min(variant.stock,maxVariantQuantity))return {ok:false,message:"Quantidade acima do disponível para "+variant.label+". Confira o que já está na sacola."};
   next[id]=total;
 }
 if(Object.keys(next).length>maxBasketLines)return {ok:false,message:"Sua sacola pode ter até 50 variações diferentes por pedido."};
 return {ok:true,cart:next};
}
