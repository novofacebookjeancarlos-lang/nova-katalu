import {UserError} from "../user-errors.ts";
import {validRailViews} from "../rail-view-metadata.ts";
import type {RailViewSet} from "../rail-view-metadata.ts";

export type ImportShipping = {weight_kg:number;height_cm:number;width_cm:number;length_cm:number};
export type PremiumImportFields = {rail_views?:RailViewSet[];cost_cents?:number;shipping?:ImportShipping};

export function parseRailViews(value:unknown,photos:string[],name:string):RailViewSet[]|undefined{
 if(value===undefined)return undefined;
 if(!validRailViews(value,photos))throw new UserError("Confira frente, costas, lateral e cabide das fotos de "+name+". Use cada imagem uma única vez na galeria.");
 return value;
}

const dimensions=[["weight_kg",.001,3],["height_cm",1,2],["width_cm",1,2],["length_cm",1,2]] as const;
export function parseImportShipping(value:unknown,name:string):ImportShipping|undefined{
 if(value===undefined)return undefined;
 const invalid=()=>new UserError("Informe peso (kg) e altura, largura e comprimento (cm) válidos de "+name+".");
 if(!value||typeof value!=="object"||Array.isArray(value))throw invalid();
 const row=value as Record<string,unknown>,result={} as ImportShipping;
 for(const [key,min,precision] of dimensions){
  const raw=row[key];
  if(typeof raw!=="number"&&typeof raw!=="string")throw invalid();
  const amount=Number(raw);
  if(!String(raw).trim()||!Number.isFinite(amount)||amount<min||amount>1000||Math.abs(amount*10**precision-Math.round(amount*10**precision))>1e-7)throw invalid();
  result[key]=amount;
 }
 return result;
}
