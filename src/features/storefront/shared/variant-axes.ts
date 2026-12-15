import type { Variant } from "../../../lib/catalog";
import { colorSwatch } from "../../../lib/variant-colors.ts";
const sizeOrder=["PP","P","M","G","GG","XG","G1","G2","G3","G4","G5"];
const isSize=(value:string)=>sizeOrder.includes(value.toUpperCase()) || /^\d{2}$/.test(value);
export function fashionAttributes(variant:Variant):Record<string,string>{
  const attrs=Object.fromEntries(Object.entries(variant.attributes??{}).filter(([,value])=>typeof value==="string"&&value.trim()));
  if(Object.keys(attrs).length) return Object.fromEntries(Object.entries(attrs).map(([key,value])=>[/^cor$/i.test(key)?"Cor":/^tamanho$/i.test(key)?"Tamanho":key,value]));
  const inferred:Record<string,string>={};
  for(const part of variant.label.split(/\s*\/\s*/)){
    const key=colorSwatch(part)?"Cor":isSize(part)?"Tamanho":undefined;
    if(!key||inferred[key]) return {};
    inferred[key]=part;
  }
  return inferred;
}
export function fashionAxes(variants:Variant[]){
  const rows=variants.map(variant=>({variant,attrs:fashionAttributes(variant)}));
  const first=rows[0]?.attrs;
  if(!first) return null;
  const keys=Object.keys(first).sort((a,b)=>(a==="Cor"?0:a==="Tamanho"?1:2)-(b==="Cor"?0:b==="Tamanho"?1:2));
  if(!keys.length||rows.some(({attrs})=>Object.keys(attrs).length!==keys.length||keys.some(key=>!attrs[key])))return null;
  if(new Set(rows.map(({attrs})=>JSON.stringify(keys.map(key=>attrs[key])))).size!==rows.length)return null;
  return {rows,keys};
}
export function fashionValues(rows:NonNullable<ReturnType<typeof fashionAxes>>["rows"],key:string){
  const values=[...new Set(rows.map(row=>row.attrs[key]!).filter(Boolean))];
  if(key==="Tamanho")values.sort((a,b)=>{
    const rank=(v:string)=>{const index=sizeOrder.indexOf(v.toUpperCase());return index>=0?index:/^\d+$/.test(v)?100+Number(v):1000;};
    return rank(a)-rank(b)||a.localeCompare(b,"pt-BR");
  });
  return values;
}

/** One choice projection for all product views. Unavailable options may still
 *  be displayed, but never become an enabled purchase selection. */
export function variantChoices(variants:Variant[],selectedId:string|undefined){
 const axes=fashionAxes(variants);
 const chosen=axes?.rows.find(row=>row.variant.id===selectedId)?.attrs??{};
 const groups=axes?.keys.map((key,index)=>{
  const preceding=axes.keys.slice(0,index);
  const candidates=axes.rows.filter(row=>preceding.every(axis=>row.attrs[axis]===chosen[axis]));
  return {key,chosen:chosen[key],values:fashionValues(candidates,key).map(value=>{
   const possible=candidates.filter(row=>row.attrs[key]===value);
   const matches=possible.filter(row=>row.variant.stock>0);
   const next=matches.find(row=>axes.keys.every(axis=>axis===key||row.attrs[axis]===chosen[axis]))??matches[0];
   return {value,nextId:next?.variant.id,variant:(next??possible[0])?.variant,available:!!next,swatch:key==="Cor"?colorSwatch(value):undefined,selected:chosen[key]===value};
  })};
 });
 const hasSize=axes?.keys.includes("Tamanho")??variants.some(item=>/tamanho/i.test(Object.keys(item.attributes??{}).join(" ")));
 const optionGroups=groups??[{key:hasSize?"Tamanho":"Opções",chosen:undefined,values:variants.map(variant=>({value:variant.label,variant,available:variant.stock>0,selected:variant.id===selectedId,nextId:variant.stock>0?variant.id:undefined,swatch:undefined}))}];
 const variant=variants.find(item=>item.id===selectedId);
 return {groups,optionGroups,hasSize,showOptions:!!axes||variants.length>1||Boolean(variant?.label&&variant.label!=="Padrão")};
}
