import { Field, Input } from "../../ui";
export const measureFields=[["weight_kg","Peso com embalagem (kg)","0.001","0.001"],["height_cm","Altura (cm)","1","0.01"],["width_cm","Largura (cm)","1","0.01"],["length_cm","Comprimento (cm)","1","0.01"]] as const;
export type MeasureField=typeof measureFields[number][0];
export type MeasureDraft=Record<MeasureField,string>;
export type ShippingMeasures=Record<MeasureField,number>;
export const emptyMeasures:MeasureDraft={weight_kg:"",height_cm:"",width_cm:"",length_cm:""};
export function measuresFromRow(row:Partial<Record<MeasureField,unknown>>|null):MeasureDraft{
 return Object.fromEntries(measureFields.map(([key])=>[key,row?.[key]==null?"":String(row[key])])) as MeasureDraft;
}
export function readShippingMeasures(draft:MeasureDraft):ShippingMeasures|null{
 if(measureFields.every(([key])=>!draft[key].trim()))return null;
 const result={} as ShippingMeasures;
 for(const [key,label,min,step] of measureFields){
  const raw=draft[key].trim().replace(",",".");
  const decimals=step==="0.001"?3:2;
  const n=Number(raw);
  if(!new RegExp("^\\d+(?:\\.\\d{1,"+decimals+"})?$").test(raw)||!Number.isFinite(n)||n<Number(min)||n>1000)
   throw Error("Informe "+label.toLocaleLowerCase("pt-BR")+" entre "+min+" e 1000, com até "+decimals+" casas decimais.");
  result[key]=n;
 }
 return result;
}
export function ShippingMeasureFields({values,change,disabled=false}:{values:MeasureDraft;change:(key:MeasureField,value:string)=>void;disabled?:boolean}){
 return <div className="pt-form-grid">{measureFields.map(([key,label,min,step])=><Field key={key} label={label}><Input name={key} type="number" inputMode="decimal" min={min} max="1000" step={step} placeholder={key==="weight_kg"?"0,500":"20"} value={values[key]} disabled={disabled} onChange={e=>change(key,e.target.value)}/></Field>)}</div>;
}
