export type BulkAction = "price_set"|"price_percent"|"price_delta"|"discount_percent"|"discount_amount"|"discount_price"|"discount_remove"|"cost_set"|"cost_clear"|"category"|"description"|"name_prefix"|"name_suffix"|"visibility"|"stock_set"|"stock_empty"|"stock_delta"|"shipping";
export type BulkValues = Record<string,string|number|boolean|null>;
export type BulkPreview = {selectedProducts:number;affectedProducts:number;affectedVariants:number;examples:{name:string;before:unknown;after:unknown}[];token:string;applied:boolean;reused:boolean};
export const monetaryActions:readonly BulkAction[]=["price_set","price_delta","discount_amount","discount_price","cost_set"];
export const percentageActions:readonly BulkAction[]=["price_percent","discount_percent"];
export const quantityActions:readonly BulkAction[]=["stock_set","stock_empty","stock_delta"];
export const priceActions:readonly BulkAction[]=["price_set","price_percent","price_delta","discount_percent","discount_amount","discount_price","discount_remove","cost_set","cost_clear"];
export function parseBulkNumber(raw:string,action:BulkAction):number|null{
 if(!raw.trim()||!/^[-+]?\d+(?:[.,]\d{1,2})?$/.test(raw.trim()))return null;
 const n=Number(raw.replace(",","."));
 if(!Number.isFinite(n))return null;
 if(percentageActions.includes(action))return n!==0&&n>=(action==="discount_percent"?0.01:-100)&&n<=(action==="discount_percent"?100:10000)?n:null;
 const value=monetaryActions.includes(action)?Math.round(n*100):n;
 if(!Number.isSafeInteger(value)||Math.abs(value)>2147483647)return null;
 if(value<0&&!["price_delta","stock_delta"].includes(action))return null;
 if(value===0&&["price_delta","stock_delta","discount_amount"].includes(action))return null;
 return value;
}
export function parseBulkPreview(raw:unknown,count:number,applied:boolean):BulkPreview{
 if(!raw||typeof raw!=="object")throw Error("BULK_RESULT_INVALID");
 const r=raw as BulkPreview;
 if(r.selectedProducts!==count||!Number.isSafeInteger(r.affectedProducts)||r.affectedProducts<0||r.affectedProducts>count||
 !Number.isSafeInteger(r.affectedVariants)||r.affectedVariants<0||r.affectedVariants>10000||
 typeof r.token!=="string"||!(/^[a-f0-9]{32}$/).test(r.token)||r.applied!==applied||
 typeof r.reused!=="boolean"||!Array.isArray(r.examples)||r.examples.length>8||r.examples.some(x=>!x||typeof x.name!=="string"||!("before" in x)||!("after" in x)))
 throw Error("BULK_RESULT_INVALID");
 return r;
}
export function bulkError(code:string|undefined,message:string|undefined){
 if(message?.includes("BULK_PREVIEW_STALE"))return "Algum produto foi alterado depois da prévia. Confira novamente antes de aplicar.";
 if(message?.includes("BULK_PRICE_INVALID"))return "O valor deixaria um dos preços negativo ou a promoção acima do preço normal. Confira os valores e a seleção.";
 if(message?.includes("BULK_STOCK_RESERVED_OR_INVALID"))return "O saldo informado é inválido ou menor que o estoque reservado para pedidos. Nenhum produto foi alterado.";
 if(message?.includes("BULK_NAME_TOO_LONG"))return "O novo nome ultrapassa 120 caracteres em algum produto.";
 if(message?.includes("BULK_TOO_MANY_VARIANTS"))return "A seleção contém mais de 10 mil variações. Divida em grupos menores.";
 if(code==="42501")return "Não foi possível autorizar esta edição. Confira o plano e os produtos selecionados.";
 if(code==="22023")return "Confira os valores da edição em massa.";
 return "Não foi possível confirmar a edição. Tente consultar novamente sem iniciar outra operação.";
}
