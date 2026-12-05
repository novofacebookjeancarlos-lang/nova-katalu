/**
 * Contract with Adão's commercial authority. A connection to a provider does
 * not imply entitlement. Codes are stable; public explanations are PT-BR.
 * No prices, invoice states, paid_until or local rights cache in operations.
 */
export const commercialOperations = [
  "catalog.product.write", "catalog.import", "catalog.category.write", "catalog.publish",
  "catalog.order", "catalog.stock.write", "storefront.checkout",
  "media.upload", "ai.consume", "ai.image", "ai.bulk",
  "integration.mercadopago", "integration.melhorenvio",
  "integration.bling", "integration.google_shopping",
  "integration.custom_domain", "integration.tiktok_shop",
] as const;
export type CommercialOperation = typeof commercialOperations[number];

export type CommercialDenialCode =
  | "COMMERCIAL_NOT_READY" | "COMMERCIAL_DENIED" | "COMMERCIAL_LIMIT_REACHED"
  | "COMMERCIAL_CONTRACT_EXPIRED" | "COMMERCIAL_STORE_SUSPENDED";
export type CommercialLimits = {
  // Canonical limits in Adão's signed paid/grant rights:
  maxProducts:number; maxPhotosPerProduct:number;
  // These are optional until Adão publishes priced category/variation capacities.
  // Missing values are NOT a local permission or a guessed numeric limit.
  maxCategories?:number|null; maxVariantsPerProduct?:number|null;
};
export type CommercialDecision = {
  allowed:boolean; code:CommercialDenialCode|null;
  revision:string|null; limits:CommercialLimits|null;
};
export type CommercialContractResponse = {
  version:1; storeId:string; operation:CommercialOperation;
  allowed:boolean; code:CommercialDenialCode|null; revision:string;
  limits:CommercialLimits|null;
};
export const commercialMessages:Record<CommercialDenialCode,string>={
  COMMERCIAL_NOT_READY:"Não foi possível confirmar os direitos da loja. Tente novamente.",
  COMMERCIAL_DENIED:"Esta operação não está disponível no contrato da loja.",
  COMMERCIAL_LIMIT_REACHED:"O limite contratado foi atingido. Consulte seus adicionais.",
  COMMERCIAL_CONTRACT_EXPIRED:"Acesso indisponível. Confira a situação do contrato.",
  COMMERCIAL_STORE_SUSPENDED:"A loja está suspensa. Consulte o suporte.",
};

const denialCodes=new Set<CommercialDenialCode>(Object.keys(commercialMessages) as CommercialDenialCode[]);
const positive=(n:unknown)=>Number.isSafeInteger(n)&&Number(n)>=0;
export function parseCommercialDecision(value:unknown,shop:string,operation:CommercialOperation):CommercialDecision {
  const unavailable:CommercialDecision={allowed:false,code:"COMMERCIAL_NOT_READY",revision:null,limits:null};
  if(!value||typeof value!=="object"||Array.isArray(value))return unavailable;
  const x=value as Partial<CommercialContractResponse>;
  if(x.version!==1||x.storeId!==shop||x.operation!==operation||
    typeof x.allowed!=="boolean"||typeof x.revision!=="string"||!x.revision||
    (x.code!==null && !denialCodes.has(x.code as CommercialDenialCode)))return unavailable;
  if(!x.allowed)return {allowed:false,code:x.code??"COMMERCIAL_DENIED",revision:x.revision,limits:null};
  if(x.code!==null)return unavailable;
  if(!x.limits||!positive(x.limits.maxProducts)||!positive(x.limits.maxPhotosPerProduct)||
     (x.limits.maxCategories!=null&&!positive(x.limits.maxCategories))||
     (x.limits.maxVariantsPerProduct!=null&&!positive(x.limits.maxVariantsPerProduct)))return unavailable;
  return {allowed:true,code:null,revision:x.revision,limits:x.limits};
}
