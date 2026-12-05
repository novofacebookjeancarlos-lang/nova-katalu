/** Read-only DTOs from Adão's canonical commercial authority.
 * Never calculate commercial prices or entitlements in UI code. */
export type CommercialOffer = {
 code:string;name:string;kind:"base"|"expansion"|"addon"|"consumption";
 mode:"catalog"|"storefront"|"any";products:number;photosPerProduct:number;
 service:string|null;dependencies:string[];maxQuantity:number;
 offerId:string|null;version:string|null;monthlyUnitCents:number|null;
 state:"available"|"unpriced"|"paused";private:boolean;
};
/** Control's privileged projection differs intentionally from the public offer DTO.
 * A draft definition need not have a published immutable offer or a price. */
export type ControlCommercialOffer = {
 code:string;name:string;kind:"base"|"expansion"|"addon"|"consumption";
 mode:"catalog"|"storefront"|"any";products:number;photosPerProduct:number;
 service:string|null;dependencies:string[];maxQuantity:number;
 privateStoreId:string|null;status:"draft"|"available"|"paused"|"archived";
 publishedOfferId:string|null;publishedVersion:string|null;monthlyUnitCents:number|null;
 salesEnabled:boolean;featureEnabled:boolean;
};
export function isControlCommercialOffer(x:unknown):x is ControlCommercialOffer {
 if(!object(x))return false;
 return typeof x.code==="string"&&typeof x.name==="string"&&
  ["base","expansion","addon","consumption"].includes(String(x.kind))&&
  ["catalog","storefront","any"].includes(String(x.mode))&&
  ["draft","available","paused","archived"].includes(String(x.status))&&
  (x.publishedOfferId===null||typeof x.publishedOfferId==="string"&&validUuid.test(x.publishedOfferId))&&
  (x.publishedVersion===null||typeof x.publishedVersion==="string")&&
  (x.privateStoreId===null||typeof x.privateStoreId==="string"&&validUuid.test(x.privateStoreId))&&
  (x.monthlyUnitCents===null||Number.isSafeInteger(x.monthlyUnitCents)&&Number(x.monthlyUnitCents)>=0)&&
  Number.isSafeInteger(x.products)&&Number.isSafeInteger(x.photosPerProduct)&&
  Number.isSafeInteger(x.maxQuantity)&&Array.isArray(x.dependencies)&&
  x.dependencies.every(y=>typeof y==="string")&&
  typeof x.salesEnabled==="boolean"&&typeof x.featureEnabled==="boolean";
}
export function parseControlCommercialCatalog(payload:unknown):ControlCommercialOffer[]{
 if(!object(payload)||!Array.isArray(payload.offers)||!payload.offers.every(isControlCommercialOffer))
  throw new Error("CONTROL_CATALOG_CONTRACT_INVALID");
 return payload.offers;
}
export function controlOfferStatus(offer:ControlCommercialOffer){
 if(offer.status==="draft")return {label:"Rascunho",tone:"neutral" as const};
 if(offer.status==="archived")return {label:"Arquivado",tone:"neutral" as const};
 if(offer.status!=="available"||!offer.featureEnabled||!offer.salesEnabled||!offer.publishedOfferId)
  return {label:"Não disponível",tone:"warning" as const};
 return {label:"Disponível",tone:"success" as const};
}
export type CommercialState={
 allowed:boolean;panelAllowed:boolean;publicAllowed:boolean;
 reason:string;source:string;mode:"catalog"|"storefront"|null;
 subscriptionId?:string;monthlyTotalCents?:number;productsUsed?:number;
 limits?:{products:number;photos_per_product:number}|null;
 services?:string[];nextDueOn?:string|null;activeUntilExclusive?:string|null;
};
export type CommercialQuote={
 quoteId:string;quoteHash:string;monthlyTotalCents:number;currency:"BRL";
 mode:"catalog"|"storefront";expiresOn:string;
 items:Array<{offerId:string;code:string;version:string;quantity:number;unitCents:number;lineCents:number;kind:string}>;
};
const validUuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
function object(x:unknown):x is Record<string,unknown>{return !!x&&typeof x==="object"&&!Array.isArray(x);}
export function isCommercialOffer(x:unknown):x is CommercialOffer{
 if(!object(x))return false;
 return typeof x.code==="string"&&typeof x.name==="string"&&
  ["base","expansion","addon","consumption"].includes(String(x.kind))&&
  ["catalog","storefront","any"].includes(String(x.mode))&&
  ["available","unpriced","paused"].includes(String(x.state))&&
  (x.offerId===null||typeof x.offerId==="string")&&
  (x.monthlyUnitCents===null||(Number.isSafeInteger(x.monthlyUnitCents)&&Number(x.monthlyUnitCents)>=0))&&
  Number.isSafeInteger(x.products)&&Number.isSafeInteger(x.photosPerProduct)&&
  Array.isArray(x.dependencies)&&x.dependencies.every(y=>typeof y==="string");
}
export function parseCommercialCatalog(payload:unknown):CommercialOffer[]{
 if(!object(payload)||!Array.isArray(payload.offers)||!payload.offers.every(isCommercialOffer))
  throw new Error("CATALOG_CONTRACT_INVALID");
 return payload.offers;
}
export function parseCommercialState(payload:unknown):CommercialState{
 const s=object(payload)?payload.state:undefined;
 if(!object(s)||typeof s.allowed!=="boolean"||typeof s.panelAllowed!=="boolean"||
    typeof s.publicAllowed!=="boolean"||typeof s.reason!=="string"||typeof s.source!=="string")
  throw new Error("COMMERCIAL_STATE_INVALID");
 return s as CommercialState;
}
export function parseQuote(payload:unknown):CommercialQuote{
 const q=object(payload)?payload.quote:undefined;
 if(!object(q)||!validUuid.test(String(q.quoteId))||
  !/^[a-f0-9]{64}$/i.test(String(q.quoteHash))||
  !Number.isSafeInteger(q.monthlyTotalCents)||Number(q.monthlyTotalCents)<1||
  q.currency!=="BRL"||typeof q.expiresOn!=="string"||!Array.isArray(q.items)||
  q.items.length<1||!q.items.every(x=>object(x)&&Number.isSafeInteger(x.lineCents)))
  throw new Error("COMMERCIAL_QUOTE_INVALID");
 return q as CommercialQuote;
}
export const money=(value:number)=>new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(value/100);
export const shortDate=(value?:string|null)=>value&&/^\d{4}-\d{2}-\d{2}/.test(value)?value.slice(8,10)+"/"+value.slice(5,7)+"/"+value.slice(0,4):"A confirmar";
