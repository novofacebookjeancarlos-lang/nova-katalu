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
 if(offer.kind==="consumption"&&offer.status==="available")return {label:"Consumo habilitado",tone:"success" as const};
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
 activeItems?:Array<{code:string;kind:string;quantity:number;priceVersion:string;monthlyUnitCents:number;itemId?:string|null}>;
 projectedItems?:Array<{code:string;kind:string;quantity:number;priceVersion:string;monthlyUnitCents:number;offerId?:string}>;
 trialOffer?:{operationId:string;days:number}|null;
 trialEligible?:boolean;
 trialBilling?:{operationId:string;dueOn:string;monthlyCents:number;cancelled:boolean;canCancel:boolean}|null;
 pendingOperations?:Array<{operationId:string;kind:string;state:string;scheduledFor:string|null;validUntil:string|null}>;
 services?:string[];nextDueOn?:string|null;activeUntilExclusive?:string|null;
};
export type FinancialTerms={quoteId:string;operationKind:"initial"|"pix_proportional"|"next_renewal";chargeCents:number;activationOn?:string;renewalOn?:string;requiresExplicitSchedule?:boolean};
export type CommercialQuote={
 terms:FinancialTerms;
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
    typeof s.publicAllowed!=="boolean"||typeof s.reason!=="string"||typeof s.source!=="string"||
    (s.trialOffer!=null&&(!object(s.trialOffer)||!validUuid.test(String(s.trialOffer.operationId))||!Number.isSafeInteger(s.trialOffer.days)||Number(s.trialOffer.days)<1||Number(s.trialOffer.days)>30))||
     (s.trialEligible!==undefined&&typeof s.trialEligible!=="boolean")||
     (s.trialBilling!=null&&(!object(s.trialBilling)||!validUuid.test(String(s.trialBilling.operationId))||typeof s.trialBilling.dueOn!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(s.trialBilling.dueOn)||!Number.isSafeInteger(s.trialBilling.monthlyCents)||Number(s.trialBilling.monthlyCents)<500||typeof s.trialBilling.cancelled!=="boolean"||typeof s.trialBilling.canCancel!=="boolean")))
  throw new Error("COMMERCIAL_STATE_INVALID");
 return s as CommercialState;
}
export function parseQuote(payload:unknown):CommercialQuote{
 const q=object(payload)?payload.quote:undefined;
 const terms=object(payload)?payload.terms:undefined;
 if(object(payload)&&payload.requiresExplicitSchedule===true)throw Error("COMMERCIAL_EXPLICIT_SCHEDULE_REQUIRED");
 if(!object(q)||!validUuid.test(String(q.quoteId))||
  !/^[a-f0-9]{64}$/i.test(String(q.quoteHash))||
  !Number.isSafeInteger(q.monthlyTotalCents)||Number(q.monthlyTotalCents)<1||
  q.currency!=="BRL"||typeof q.expiresOn!=="string"||!Array.isArray(q.items)||
  q.items.length<1||!q.items.every(x=>object(x)&&Number.isSafeInteger(x.lineCents)))
  throw new Error("COMMERCIAL_QUOTE_INVALID");
 if(!object(terms)||terms.quoteId!==q.quoteId||
  !["initial","pix_proportional","next_renewal"].includes(String(terms.operationKind))||
  !Number.isSafeInteger(terms.chargeCents)||Number(terms.chargeCents)<0||
  (terms.operationKind==="initial"&&terms.chargeCents!==q.monthlyTotalCents)||
  (terms.operationKind==="next_renewal"&&terms.chargeCents!==0)||
  (terms.operationKind==="pix_proportional"&&Number(terms.chargeCents)<500))
  throw Error("COMMERCIAL_FINANCIAL_TERMS_INVALID");
 return {...q,terms} as CommercialQuote;
}
export const money=(value:number)=>new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(value/100);
export const shortDate=(value?:string|null)=>value&&/^\d{4}-\d{2}-\d{2}/.test(value)?value.slice(8,10)+"/"+value.slice(5,7)+"/"+value.slice(0,4):"A confirmar";

export type CanonicalInvoice={payment_id:string;provider_status:string;result:string;amount_cents:number;refund_done_cents:number|null;due_on:string|null;lines:Array<{offerCode:string;quantity:number;allocatedCents:number}>};
export function parseInvoices(value:unknown):CanonicalInvoice[]{
 if(!Array.isArray(value)||!value.every(x=>object(x)&&typeof x.payment_id==="string"&&typeof x.provider_status==="string"&&typeof x.result==="string"&&Number.isSafeInteger(x.amount_cents)&&(x.refund_done_cents===null||Number.isSafeInteger(x.refund_done_cents))&&Array.isArray(x.lines)&&x.lines.every(y=>object(y)&&typeof y.offerCode==="string"&&Number.isSafeInteger(y.quantity)&&Number.isSafeInteger(y.allocatedCents))))throw Error("COMMERCIAL_INVOICE_INVALID");
 return value as CanonicalInvoice[];
}

export type FinanceOperation={operationId:string;state:string;kind:string;amountCents:number|null;scheduledFor:string|null;renewalOn:string|null;validUntil:string|null};
export type MerchantFinance={subscriptionId:string|null;currentMonthlyCents:number;futureMonthlyCents:number|null;projectedMonthlyCents:number|null;nextDueOn:string|null;financialStatus:string|null;syncReview:boolean;recurrencePending:boolean;cancellation:{operationId:string;effectiveOn:string;providerVerified:boolean}|null;operations:FinanceOperation[];invoices:CanonicalInvoice[]};
export function parseMerchantFinance(payload:unknown):MerchantFinance{
 const f=object(payload)?payload.finance:null;
 const cents=(x:unknown)=>x===null||Number.isSafeInteger(x)&&Number(x)>=0;
 const date=(x:unknown)=>x===null||typeof x==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x);
 if(!object(f)||!(f.subscriptionId===null||validUuid.test(String(f.subscriptionId)))||!cents(f.currentMonthlyCents)||f.currentMonthlyCents===null||!cents(f.futureMonthlyCents)||!cents(f.projectedMonthlyCents)||!date(f.nextDueOn)||typeof f.syncReview!=="boolean"||typeof f.recurrencePending!=="boolean"||!(f.financialStatus===null||typeof f.financialStatus==="string")||!Array.isArray(f.operations)||!f.operations.every(o=>object(o)&&validUuid.test(String(o.operationId))&&typeof o.state==="string"&&typeof o.kind==="string"&&cents(o.amountCents)&&date(o.scheduledFor)&&date(o.renewalOn)&&(o.validUntil===null||typeof o.validUntil==="string")))throw Error("COMMERCIAL_FINANCE_INVALID");
 const c=f.cancellation;
 if(c!==null&&(!object(c)||!validUuid.test(String(c.operationId))||!date(c.effectiveOn)||c.effectiveOn===null||typeof c.providerVerified!=="boolean"))throw Error("COMMERCIAL_CANCEL_INVALID");
 return {...f,invoices:parseInvoices(f.invoices)} as MerchantFinance;
}
export function isScheduledOperation(op:FinanceOperation){return op.kind!=="initial"&&op.amountCents===0&&op.scheduledFor!==null;}

/** Presentation only: never changes the server's offer identity or financial price. */
export function commercialOfferName(code:string):string {
 const labels:Record<string,string>={
  "plan.storefront.base":"Loja virtual",
  "plan.catalog.base":"Catálogo",
  "addon.custom_domain":"Domínio próprio",
  "addon.bling":"Bling",
  "addon.tiktok_shop":"TikTok Shop",
  "expansion.products.plus100":"Pacote +100 produtos",
  "expansion.photos.plus5":"Pacote +5 fotos por produto",
  "service.ai.usage":"Uso de IA",
  "addon.google_shopping":"Google Shopping",
  "addon.bulk_ai":"IA em lote",
  "addon.erp_export":"Exportação ERP e contador",
 };
 return labels[code]??"Serviço contratado";
}
/** Translate a verified provider status without changing its canonical code. */
export function commercialPaymentStatusLabel(status:string):string {
 const labels:Record<string,string>={RECEIVED:"Recebido",CONFIRMED:"Confirmado",PENDING:"Pendente",OVERDUE:"Vencido",REFUNDED:"Estornado",DELETED:"Cancelado"};
 return labels[status]??"Em análise";
}

/** A concession is access, not evidence of recurring debt. Use only covered items for paid access. */
export function planAccountSummary(s:CommercialState){
 const granted=s.allowed&&["trial","courtesy","lifetime"].includes(s.source);
 const paid=s.allowed&&s.source==="paid";
 const items=paid&&Array.isArray(s.activeItems)?s.activeItems:undefined;
 const monthly=items?.length&&items.every(i=>i&&typeof i==="object"&&Number.isSafeInteger(i.monthlyUnitCents)&&i.monthlyUnitCents>=0&&Number.isSafeInteger(i.quantity)&&i.quantity>0)&&items.filter(i=>i.kind==="base").length===1?items.reduce((sum,i)=>sum+i.monthlyUnitCents*i.quantity,0):null;
 const limit=s.allowed?s.limits?.products:undefined, used=s.productsUsed;
 const usageKnown=typeof used==="number"&&Number.isSafeInteger(used)&&used>=0&&typeof limit==="number"&&Number.isSafeInteger(limit)&&limit>0;
 return {granted,paid,monthly:monthly!==null&&Number.isSafeInteger(monthly)?monthly:null,
  label:s.allowed?(s.source==="trial"?"Período de teste":s.source==="courtesy"?"Em cortesia":s.source==="lifetime"?"Acesso vitalício":paid?"Assinatura ativa":"Acesso vigente"):s.reason==="store_suspended"?"Acesso suspenso":s.reason==="awaiting_payment"?"Aguardando pagamento":"Sem acesso ativo",
  remaining:usageKnown?Math.max(0,limit-used):null, percent:usageKnown?Math.min(100,Math.round(used/limit*100)):null};
}

/** Only standard public offers enter the self-service plan chooser. Private
 * offers remain in the authorized server catalog for existing contracts. */
export function publicBasePlans(offers:CommercialOffer[]):CommercialOffer[]{
 return offers.filter(o=>o.kind==="base"&&o.private===false&&
  (o.code==="plan.catalog.base"||o.code==="plan.storefront.base"));
}
export function lastCoveredDate(exclusive?:string|null):string {
 if(!exclusive||!/^\d{4}-\d{2}-\d{2}$/.test(exclusive))return "A confirmar";
 const day=new Date(exclusive+"T00:00:00Z");
 if(!Number.isFinite(day.getTime())||day.toISOString().slice(0,10)!==exclusive)return "A confirmar";
 day.setUTCDate(day.getUTCDate()-1);
 return shortDate(day.toISOString());
}

/** A reduction always takes effect at the next renewal, including mixed baskets.
 * Presentation only: the server still calculates and validates every term. */
export function addonChangeSchedule(projected:CommercialState["projectedItems"],changes:Record<string,number>,requested:boolean):boolean{
 return requested||Object.entries(changes).some(([code,quantity])=>
  quantity<(projected??[]).filter(item=>item.code===code).reduce((n,item)=>n+item.quantity,0));
}
export function validAddonQuantity(value:number,max:number):boolean{
 return Number.isSafeInteger(value)&&value>=0&&Number.isSafeInteger(max)&&max>=1&&value<=max;
}

type ProjectedItem=NonNullable<CommercialState["projectedItems"]>[number];
type AddonEdit={offer:CommercialOffer;quantity:number};
function contractedQuantity(offer:CommercialOffer,items:ProjectedItem[]){
 return items.filter(i=>i.code===offer.code).reduce((n,i)=>n+i.quantity,0);
}
export function addonQuantityLimit(offer:CommercialOffer,items:CommercialState["projectedItems"]):number{
 const existing=(items??[]).filter(i=>i.code===offer.code);
 const prior=contractedQuantity(offer,existing);
 const current=offer.state==="available"&&!!offer.offerId&&existing.every(i=>i.priceVersion===offer.version&&i.monthlyUnitCents===offer.monthlyUnitCents);
 return current?offer.maxQuantity:prior;
}
/** Send immutable IDs returned by the server for retained lines. Never substitute
 * the current price for a contracted price. The server independently validates. */
export function buildAddonBasket(projected:ProjectedItem[],offers:CommercialOffer[],edits:Record<string,AddonEdit>){
 const basket=new Map<string,{offerId:string;quantity:number}>();
 const codes=new Set([...projected.map(i=>i.code),...Object.keys(edits)]);
 for(const code of codes){
  const old=projected.filter(i=>i.code===code),edit=edits[code];
  const oldQty=old.reduce((n,i)=>n+i.quantity,0);
  const quantity=edit?edit.quantity:oldQty;
  const current=offers.find(o=>o.code===code);
  if(!Number.isSafeInteger(quantity)||quantity<0||
     (edit&&(!current||edit.offer.code!==code||!validAddonQuantity(quantity,addonQuantityLimit(current,projected)))))
   throw Error("COMMERCIAL_EXISTING_PRICE_UNAVAILABLE");
  if(quantity===0)continue;
  if(old.length){
   const identity=old[0].offerId??(current?.version===old[0].priceVersion&&current?.monthlyUnitCents===old[0].monthlyUnitCents?current.offerId:null);
   if(!identity||old.some(i=>i.priceVersion!==old[0].priceVersion||i.monthlyUnitCents!==old[0].monthlyUnitCents||(i.offerId&&i.offerId!==identity)))
    throw Error("COMMERCIAL_EXISTING_PRICE_UNAVAILABLE");
   basket.set(code,{offerId:identity,quantity});
  }else{
   if(!current?.offerId||current.state!=="available")throw Error("COMMERCIAL_EXISTING_PRICE_UNAVAILABLE");
   basket.set(code,{offerId:current.offerId,quantity});
  }
 }
 return [...basket.values()];
}
