import { getMerchantProviderToken } from "../commerce/provider-token.server.ts";
import { brlToCents } from "./contracts.ts";

export type PackageLine = {
  id: string; quantity: number; unit_price_cents: number;
  width_cm: number; height_cm: number; length_cm: number; weight_kg: number;
};
export type ShipmentVolume={height:number;width:number;length:number;weight:number};
export function parseShipmentVolumes(raw:unknown):ShipmentVolume[]{
  if(!Array.isArray(raw)||!raw.length||raw.length>50)return [];
  const volumes:ShipmentVolume[]=[];
  for(const p of raw){
    if(!p||typeof p!=="object"||!p.dimensions)return [];
    const v={height:Number(p.dimensions.height),width:Number(p.dimensions.width),length:Number(p.dimensions.length),weight:Number(p.weight)};
    if(![v.height,v.width,v.length].every(x=>Number.isFinite(x)&&x>=1&&x<=1000)||!Number.isFinite(v.weight)||v.weight<=0||v.weight>1000)return [];
    volumes.push(v);
  }
  return volumes;
}

export type ShippingRate = {
  serviceId:string;name:string;priceCents:number;days:number|null;volumes?:ShipmentVolume[];
};
export function shippingProduct(line:PackageLine) {
  if (!line.id || !Number.isSafeInteger(line.quantity) || line.quantity<1 ||
      !Number.isFinite(line.width_cm) || !Number.isFinite(line.height_cm) ||
      !Number.isFinite(line.length_cm) || !Number.isFinite(line.weight_kg) ||
      [line.width_cm,line.height_cm,line.length_cm].some(value=>value<1 || value>1000) ||
      line.weight_kg<=0 || line.weight_kg>1000 ||
      !Number.isSafeInteger(line.unit_price_cents) || line.unit_price_cents<0)
    throw new Error("Configure peso e dimensões válidos de todos os produtos da loja.");
  return {
    id:line.id,width:line.width_cm,height:line.height_cm,length:line.length_cm,
    weight:line.weight_kg,insurance_value:line.unit_price_cents/100,quantity:line.quantity,
  };
}
export function meShippingOrigin(env:NodeJS.ProcessEnv=process.env) {
  const mode=env.ME_MODE ?? "sandbox";
  if (mode==="sandbox") return "https://sandbox.melhorenvio.com.br";
  if (mode==="production" && env.ME_PRODUCTION_ENABLED==="true")
    return "https://www.melhorenvio.com.br";
  throw new Error("Melhor Envio comercial não homologado.");
}
type MERate = {
  id:string|number;name?:string;price?:string;custom_price?:string|number;
  custom_delivery_time?:number;delivery_time?:number;error?:string|null;
  company?:{name?:string};packages?:unknown;
};
export function parseShippingRates(body:unknown):ShippingRate[] {
  if (!Array.isArray(body)) throw new Error("Cotação do Melhor Envio inválida.");
  const rates:ShippingRate[]=[];
  for (const rate of body as MERate[]) {
    if (rate.error || !rate.id || typeof rate.custom_price==="undefined") continue;
    try {
      const cents=brlToCents(rate.custom_price);
      const delivery=rate.custom_delivery_time ?? rate.delivery_time;
      if (cents<=0) continue;
      rates.push({
        serviceId:String(rate.id),
        name:[rate.company?.name,rate.name].filter(Boolean).join(" - ").slice(0,160),
        priceCents:cents,
        days:Number.isSafeInteger(delivery) && delivery!>=0 ? delivery! : null,
        volumes:parseShipmentVolumes(rate.packages),
      });
    } catch { /* A resposta de um único serviço não torna os demais inválidos. */ }
  }
  return rates.sort((a,b)=>a.priceCents-b.priceCents);
}

/** Cota por produto. Todos os pesos, dimensões e preços vêm do banco. */
export async function calculateShipping(
  storeId:string,originCep:string,destinationCep:string,products:PackageLine[],
):Promise<ShippingRate[]> {
  if (!/^\d{8}$/.test(originCep) || !/^\d{8}$/.test(destinationCep) ||
      products.length<1 || products.length>50) throw new Error("Origem, destino ou carrinho inválidos.");
  const token=await getMerchantProviderToken(storeId,"melhorenvio");
  const userAgent=process.env.ME_USER_AGENT;
  if (!userAgent || !userAgent.includes("@")) throw new Error("Configure o contato técnico do Melhor Envio.");
  const response=await fetch(meShippingOrigin()+"/api/v2/me/shipment/calculate",{
    method:"POST",signal:AbortSignal.timeout(15_000),
    headers:{
      Authorization:"Bearer "+token,"Content-Type":"application/json",
      Accept:"application/json","User-Agent":userAgent,
    },
    body:JSON.stringify({
      from:{postal_code:originCep},to:{postal_code:destinationCep},
      products:products.map(shippingProduct),
      options:{receipt:false,own_hand:false},
    }),
  });
  if (!response.ok) throw new Error("Cotação indisponível no Melhor Envio.");
  return parseShippingRates(await response.json());
}
