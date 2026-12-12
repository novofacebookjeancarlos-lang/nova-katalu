import type { Variant } from "../../../../lib/catalog";
import { colorSwatch } from "../../../../lib/variant-colors";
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
