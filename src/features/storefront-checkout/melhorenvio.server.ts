import { melhorEnvioUserAgent } from "../commerce/oauth-providers.server.ts";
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
    return "https://melhorenvio.com.br";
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

export class ShippingQuoteError extends Error {
  constructor(readonly code:"ME_NETWORK"|"ME_REDIRECT"|"ME_AUTHORIZATION"|"ME_HTTP"|"ME_RESPONSE"|"ME_CONFIGURATION",readonly status?:number,readonly rejectedFields:readonly string[]=[],readonly reason?:string){
    super(code);this.name="ShippingQuoteError";
  }
}

/** Only fixed field names and categories may cross the provider diagnostic boundary. */
export function shippingValidationDetails(raw:unknown):{fields:string[];reason?:string}{
  if(!raw||typeof raw!=="object"||Array.isArray(raw))return {fields:[]};
  const data=raw as Record<string,unknown>;
  const errors=data.errors;
  const entries=errors&&typeof errors==="object"&&!Array.isArray(errors)?Object.entries(errors):[];
  const fields=entries.map(([key])=>key)
    .filter(key=>/^(?:from\.postal_code|to\.postal_code|products(?:\.\d{1,2}(?:\.(?:id|width|height|length|weight|insurance_value|quantity))?)?|volumes(?:\.\d{1,2}(?:\.(?:width|height|length|weight|insurance))?)?|options(?:\.(?:receipt|own_hand))?|services)$/.test(key)).slice(0,12);
  // Some provider responses use error, detail or nested error objects instead of Laravel's errors map.
  const strings:string[]=[];
  function collect(value:unknown,depth=0){
    if(depth>4||strings.length>=30)return;
    if(typeof value==="string"){strings.push(value.slice(0,300));return;}
    if(Array.isArray(value)){for(const item of value.slice(0,20))collect(item,depth+1);return;}
    if(value&&typeof value==="object"){for(const [key,item] of Object.entries(value).slice(0,20))
      if(!/token|secret|authorization|password|email|document|address|phone/i.test(key))collect(item,depth+1);}
  }
  collect(raw);
  const messages=strings.join(" ").slice(0,3000).toLowerCase();
  const reason=/postal|\bcep\b/.test(messages)?"CEP":/\b(id|identifier)\b/.test(messages)&&/max|maior|length|caract|characters/.test(messages)?"ID_LENGTH":
    /permiss|autoriz|scope|permission/.test(messages)?"AUTHORIZATION":/conta|account|cadastro|profile/.test(messages)?"ACCOUNT":
    /segur|insurance/.test(messages)?"INSURANCE":/peso|weight|dimens|height|width|length|altura|largura|comprimento/.test(messages)?"MEASURES":
    /servi[cç]|service|transportadora|carrier/.test(messages)?"SERVICE":
    /user.agent|contato t[eé]cnico/.test(messages)?"USER_AGENT":/homolog|application|aplica[cç][aã]o|integration|integra[cç][aã]o/.test(messages)?"APPLICATION":
    /json|payload|request body|corpo da requisi[cç][aã]o/.test(messages)?"REQUEST_FORMAT":undefined;
  return {fields,reason};
}

/** Keep a POST only on the official quote endpoint; never forward credentials to an arbitrary redirect. */
export async function requestShippingQuote(origin:string,token:string,userAgent:string,payload:unknown,request:typeof fetch=fetch):Promise<unknown>{
  const path="/api/v2/me/shipment/calculate";
  const allowed=new Set(origin==="https://melhorenvio.com.br"?[origin,"https://www.melhorenvio.com.br"]:[origin]);
  let url=new URL(path,origin);
  const signal=AbortSignal.timeout(15000);
  const headers={Authorization:"Bearer "+token,"Content-Type":"application/json",Accept:"application/json","User-Agent":userAgent};
  const body=JSON.stringify(payload);
  for(let hop=0;hop<3;hop++){
    let response:Response;
    try{response=await request(url.toString(),{method:"POST",redirect:"manual",signal,headers,body});}
    catch{throw new ShippingQuoteError("ME_NETWORK");}
    if([301,302,307,308].includes(response.status)){
      let next:URL;
      try{const location=response.headers.get("location");if(!location)throw new Error();next=new URL(location,url);}
      catch{throw new ShippingQuoteError("ME_REDIRECT",response.status);}
      if(!allowed.has(next.origin)||next.username||next.password||next.search||next.hash||next.pathname.replace(/\/$/,"")!==path)
        throw new ShippingQuoteError("ME_REDIRECT",response.status);
      url=next;continue;
    }
    if(response.status>=300&&response.status<400)throw new ShippingQuoteError("ME_REDIRECT",response.status);
    if(!response.ok){
      let details:{fields:string[];reason?:string}={fields:[]};
      if(response.status===422){
        try{
          const raw:unknown=await response.json();
          details=shippingValidationDetails(Array.isArray(raw)?{errors:raw}:raw);
          if(!details.reason&&!details.fields.length)details.reason=raw&&typeof raw==="object"?"VALIDATION_UNSPECIFIED":"VALIDATION_NON_OBJECT";
        }catch{details.reason="VALIDATION_NON_JSON";}
      }
      throw new ShippingQuoteError(response.status===401||response.status===403?"ME_AUTHORIZATION":"ME_HTTP",response.status,details.fields,details.reason);
    }
    try{return await response.json();}catch{throw new ShippingQuoteError("ME_RESPONSE",response.status);}
  }
  throw new ShippingQuoteError("ME_REDIRECT");
}

/** Cota por produto. Todos os pesos, dimensões e preços vêm do banco. */
export async function calculateShipping(
  storeId:string,originCep:string,destinationCep:string,products:PackageLine[],
):Promise<ShippingRate[]> {
  if (!/^\d{8}$/.test(originCep) || !/^\d{8}$/.test(destinationCep) ||
      products.length<1 || products.length>50) throw new Error("Origem, destino ou carrinho inválidos.");
  let origin:string,userAgent:string;
  try{origin=meShippingOrigin();userAgent=melhorEnvioUserAgent();}
  catch{throw new ShippingQuoteError("ME_CONFIGURATION");}
  let token:string;
  try{token=await getMerchantProviderToken(storeId,"melhorenvio");}
  catch{throw new ShippingQuoteError("ME_AUTHORIZATION");}
  const payload={
    from:{postal_code:originCep},to:{postal_code:destinationCep},
    // These IDs are only package-calculation references, not catalog identifiers.
    // Keep them unique within the request and short; the provider never needs our UUIDs.
    products:products.map((line,index)=>shippingProduct({...line,id:"item-"+(index+1)})),
    options:{receipt:false,own_hand:false},
  };
  let result:unknown;
  try{result=await requestShippingQuote(origin,token,userAgent,payload);}
  catch(error){
    // For a single measured item, its exact shipping dimensions already define one volume.
    // The provider documents both product and volume calculation. No estimated dimensions,
    // carrier overrides, paid operations or retry of ambiguous transport failures.
    const line=products.length===1&&products[0].quantity===1?products[0]:undefined;
    if(!(error instanceof ShippingQuoteError)||error.status!==422||!line||
      error.reason==="AUTHORIZATION"||error.reason==="ACCOUNT"||error.reason==="CEP"||error.reason==="APPLICATION"||error.reason==="USER_AGENT")throw error;
    const {width,height,length,weight,insurance_value}=shippingProduct(line);
    const volumePayload={from:payload.from,to:payload.to,volumes:[{width,height,length,weight,insurance:insurance_value}],options:payload.options};
    result=await requestShippingQuote(origin,token,userAgent,volumePayload);
  }
  try{return parseShippingRates(result);}catch{throw new ShippingQuoteError("ME_RESPONSE");}
}
