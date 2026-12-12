import type {CommercialIntent,CommercialOffer,CommercialQuote,ContractSnapshot,QuoteAcceptance,ProviderScope,TrustedCommercialContext,LimitSnapshot} from './contracts.ts';

const codePattern=/^[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*)*$/;
const dayPattern=/^\d{4}-\d{2}-\d{2}$/;
const uuidPattern=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
// Runtime guard: a browser-deserialized object is never an accepted server quote.
const trustedQuotes=new WeakSet<object>();
export function assertUuid(value:unknown):asserts value is string {
  if(typeof value!=='string'||!uuidPattern.test(value))throw Error('IDENTITY_INVALID');
}
export function assertServiceCode(value:unknown):asserts value is string {
  if(typeof value!=='string'||value.length>80||!codePattern.test(value))throw Error('SERVICE_CODE_INVALID');
}
export function assertDay(value:unknown):asserts value is string {
  if(typeof value!=='string'||!dayPattern.test(value)||Number.isNaN(Date.parse(`${value}T00:00:00.000Z`))||
    new Date(`${value}T00:00:00.000Z`).toISOString().slice(0,10)!==value)throw Error('DAY_INVALID');
}
export function assertCents(value:unknown,allowZero=false):asserts value is number {
  if(!Number.isSafeInteger(value)||(value as number)<(allowZero?0:1)||(value as number)>2147483647)throw Error('CENTS_INVALID');
}
export function checkedTotalCents(unit:number,qty:number):number {
  assertCents(unit);if(!Number.isSafeInteger(qty)||qty<1)throw Error('QUANTITY_INVALID');
  const amount=unit*qty;assertCents(amount);return amount;
}
export function assertProviderScope(value:unknown):asserts value is ProviderScope {
  if(!value||typeof value!=='object'||Array.isArray(value))throw Error('PROVIDER_SCOPE_REQUIRED');
  const v=value as Record<string,unknown>;
  if((v.environment!=='production'&&v.environment!=='sandbox')||typeof v.accountId!=='string'||
     !/^[a-zA-Z0-9_.:-]{2,120}$/.test(v.accountId))throw Error('PROVIDER_SCOPE_INVALID');
}
export function sameProvider(a:ProviderScope,b:ProviderScope):boolean {
  assertProviderScope(a);assertProviderScope(b);
  return a.environment===b.environment&&a.accountId===b.accountId;
}
export function assertLimits(limits:unknown):asserts limits is LimitSnapshot {
  if(!limits||typeof limits!=='object'||Array.isArray(limits))throw Error('LIMITS_INVALID');
  for(const [resource,amount] of Object.entries(limits)){
    assertServiceCode(resource);
    if(amount!=='unlimited'&&(!Number.isSafeInteger(amount)||(amount as number)<0||(amount as number)>2147483647))throw Error('LIMITS_INVALID');
  }
}
function sameLimits(a:LimitSnapshot,b:LimitSnapshot):boolean {
  const ak=Object.keys(a).sort(),bk=Object.keys(b).sort();
  return ak.length===bk.length&&ak.every((key,i)=>key===bk[i]&&a[key]===b[key]);
}
export function validateOffer(input:CommercialOffer):CommercialOffer {
  if(!input||typeof input!=='object')throw Error('OFFER_INVALID');
  assertUuid(input.id);assertServiceCode(input.serviceCode);
  if(typeof input.priceVersion!=='string'||input.priceVersion.length>80||!/^[-a-z0-9._]+$/i.test(input.priceVersion))throw Error('PRICE_VERSION_INVALID');
  if(typeof input.name!=='string'||!input.name.trim()||input.name.length>140||input.currency!=='BRL'||
    !['MONTHLY','ONE_TIME'].includes(input.cycle)||typeof input.sellable!=='boolean'||typeof input.featureEnabled!=='boolean')throw Error('OFFER_INVALID');
  assertCents(input.unitCents);
  if(!Number.isSafeInteger(input.minQuantity)||!Number.isSafeInteger(input.maxQuantity)||input.minQuantity<1||
     input.maxQuantity<input.minQuantity||input.maxQuantity>10000)throw Error('QUANTITY_INVALID');
  if(input.cycle==='MONTHLY'&&(input.minQuantity!==1||input.maxQuantity!==1))throw Error('RECURRING_QUANTITY_INVALID');
  checkedTotalCents(input.unitCents,input.maxQuantity);assertLimits(input.limits);
  return input;
}
export function validateQuote(input:CommercialQuote):CommercialQuote {
  if(!input||typeof input!=='object')throw Error('QUOTE_INVALID');
  assertUuid(input.id);assertUuid(input.storeId);assertUuid(input.actorId);assertUuid(input.offerId);
  assertProviderScope(input.provider);assertServiceCode(input.serviceCode);
  if(typeof input.priceVersion!=='string'||input.priceVersion.length>80||!/^[-a-z0-9._]+$/i.test(input.priceVersion)||
     input.currency!=='BRL'||(input.cycle!=='MONTHLY'&&input.cycle!=='ONE_TIME'))throw Error('QUOTE_INVALID');
  assertCents(input.unitCents);assertCents(input.totalCents);
  if(!Number.isSafeInteger(input.quantity)||input.quantity<1||input.quantity>10000||
     (input.cycle==='MONTHLY'&&input.quantity!==1)||checkedTotalCents(input.unitCents,input.quantity)!==input.totalCents)throw Error('QUOTE_MISMATCH');
  assertDay(input.issuedOn);assertDay(input.expiresOn);
  if(input.expiresOn<input.issuedOn)throw Error('QUOTE_DATES_INVALID');
  assertLimits(input.limits);return input;
}
/** Server-only creation, adapter must persist the returned snapshot before showing it. */
export function makeQuote(offer:CommercialOffer,args:{id:string;context:TrustedCommercialContext;quantity:number;issuedOn:string;expiresOn:string}):CommercialQuote {
  validateOffer(offer);assertTrustedContext(args.context);
  if(!offer.sellable||!offer.featureEnabled)throw Error('NOT_FOR_SALE');
  if(!Number.isSafeInteger(args.quantity)||args.quantity<offer.minQuantity||args.quantity>offer.maxQuantity)throw Error('QUANTITY_INVALID');
  const quote:CommercialQuote={id:args.id,storeId:args.context.storeId,actorId:args.context.actorId,
    provider:Object.freeze({...args.context.provider}),offerId:offer.id,serviceCode:offer.serviceCode,priceVersion:offer.priceVersion,
    currency:'BRL',cycle:offer.cycle,quantity:args.quantity,unitCents:offer.unitCents,
    totalCents:checkedTotalCents(offer.unitCents,args.quantity),issuedOn:args.issuedOn,expiresOn:args.expiresOn,
    limits:Object.freeze({...offer.limits})};
  validateQuote(quote);const result=Object.freeze(quote);trustedQuotes.add(result);return result;
}
export function assertTrustedContext(context:TrustedCommercialContext):void {
  if(!context||context.authorized!==true)throw Error('AUTHORIZATION_REQUIRED');
  assertUuid(context.storeId);assertUuid(context.actorId);assertProviderScope(context.provider);
}
/** Pure validator; only the *server use case* may call it with a repository-loaded quote. */
export function acceptQuote(quote:CommercialQuote,offer:CommercialOffer,input:QuoteAcceptance,
   context:TrustedCommercialContext,today:string,requireCurrentVersion=true):CommercialQuote {
  assertTrustedContext(context);validateQuote(quote);validateOffer(offer);assertDay(today);
  if(!input||input.confirmed!==true)throw Error('ACCEPTANCE_REQUIRED');
  assertUuid(input.quoteId);assertUuid(input.operationId);assertCents(input.expectedTotalCents);
  if(input.quoteId!==quote.id||quote.storeId!==context.storeId||quote.actorId!==context.actorId||
    !sameProvider(quote.provider,context.provider)||input.expectedTotalCents!==quote.totalCents||
    input.expectedPriceVersion!==quote.priceVersion)throw Error('QUOTE_MISMATCH');
  if(today<quote.issuedOn||today>quote.expiresOn)throw Error('QUOTE_EXPIRED');
  if(offer.id!==quote.offerId||offer.serviceCode!==quote.serviceCode||offer.cycle!==quote.cycle||
    offer.currency!==quote.currency||!offer.sellable||!offer.featureEnabled)throw Error('OFFER_UNAVAILABLE');
  if(requireCurrentVersion&&offer.priceVersion!==quote.priceVersion)throw Error('PRICE_STALE');
  // Invariant: a quote snapshot matches its exact published offer revision.
  if(offer.priceVersion===quote.priceVersion&&(offer.unitCents!==quote.unitCents||
    quote.quantity<offer.minQuantity||quote.quantity>offer.maxQuantity||!sameLimits(offer.limits,quote.limits)))throw Error('QUOTE_TAMPERED');
  trustedQuotes.add(quote);return quote;
}
/** An identity key alone cannot prevent concurrent writes: adapter MUST enforce UNIQUE+transaction. */
export function makeContractIntent(quote:CommercialQuote,operationId:string,current:readonly ContractSnapshot[],today:string):CommercialIntent {
  validateQuote(quote);assertUuid(operationId);assertDay(today);
  if(!trustedQuotes.has(quote))throw Error('QUOTE_NOT_TRUSTED');
  if(quote.cycle==='MONTHLY'&&current.some(c=>c.storeId===quote.storeId&&sameProvider(c.provider,quote.provider)&&
     c.serviceCode===quote.serviceCode&&(c.status!=='canceled'||(!!c.paidUntil&&c.paidUntil>=today))))throw Error('CONTRACT_EXISTS_RECONCILE');
  return Object.freeze({id:operationId,operationId,idempotencyKey:operationId,quoteId:quote.id,offerId:quote.offerId,
    storeId:quote.storeId,actorId:quote.actorId,provider:quote.provider,serviceCode:quote.serviceCode,
    kind:quote.cycle==='MONTHLY'?'recurring':'one_time',currency:'BRL',amountCents:quote.totalCents,
    priceVersion:quote.priceVersion,externalReference:`katalu-commercial-${operationId}`,
    separateSubscription:quote.cycle==='MONTHLY'});
}
/** Stable across retry; never include network timestamps or changing provider state. */
export function acceptanceFingerprint(ctx:TrustedCommercialContext,input:QuoteAcceptance):string {
  assertTrustedContext(ctx);assertUuid(input.quoteId);assertUuid(input.operationId);assertCents(input.expectedTotalCents);
  if(input.confirmed!==true||typeof input.expectedPriceVersion!=='string'||!input.expectedPriceVersion)throw Error('ACCEPTANCE_REQUIRED');
  return JSON.stringify([ctx.provider.environment,ctx.provider.accountId,ctx.storeId,ctx.actorId,
    input.quoteId,input.operationId,input.expectedTotalCents,input.expectedPriceVersion]);
}
