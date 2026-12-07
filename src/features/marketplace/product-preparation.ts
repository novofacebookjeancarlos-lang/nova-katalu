import type {MerchantProduct} from "../../components/merchant/types";

export const basicRequirements=[
 {id:"name",label:"Preencha o nome do produto"},
 {id:"photo",label:"Adicione uma foto do produto"},
 {id:"description",label:"Escreva uma descrição"},
 {id:"category",label:"Escolha uma categoria"},
 {id:"price",label:"Confira o preço e as variações: o valor deve ser maior que zero"},
] as const;
export type BasicRequirement=(typeof basicRequirements)[number]["id"];
const filled=(v:unknown)=>typeof v==="string"&&v.trim().length>0;
const positive=(v:unknown)=>typeof v==="number"&&Number.isSafeInteger(v)&&v>0;
export type PreparationRow={id:string;name:string;missing:BasicRequirement[]};
/** Advisory only. Does not decide publishability, change a product or replace
 * channel-specific requirements. Hidden products are deliberately excluded. */
export function reviewProductBasics(products:readonly MerchantProduct[]){
 const rows:PreparationRow[]=products.filter(p=>p.visible===true).map(p=>{
  const missing:BasicRequirement[]=[];
  if(!filled(p.name))missing.push("name");
  if(!Array.isArray(p.photos)||!p.photos.some(filled))missing.push("photo");
  if(!filled(p.description))missing.push("description");
  if(!filled(p.category_id))missing.push("category");
  const base=p.sale_price_cents??p.price_cents;
  if(!positive(base)||!Array.isArray(p.variants)||p.variants.some(v=>!positive(v.price_cents??base)))missing.push("price");
  return {id:p.id,name:filled(p.name)?p.name:"Produto sem nome",missing};
 });
 const pending=rows.filter(p=>p.missing.length>0);
 return {total:rows.length,withoutBasicIssues:rows.length-pending.length,pending};
}
