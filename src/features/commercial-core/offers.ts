import type { CommercialIntent, CommercialOffer, CommercialQuote, ContractSnapshot, QuoteAcceptance } from "./contracts.ts";

const codePattern = /^[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*)*$/;
const dayPattern = /^\d{4}-\d{2}-\d{2}$/;
const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export function assertServiceCode(value: unknown): asserts value is string {
  if (typeof value !== "string" || value.length > 80 || !codePattern.test(value)) throw Error("SERVICE_CODE_INVALID");
}
export function assertDay(value: unknown): asserts value is string {
  if (typeof value !== "string" || !dayPattern.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00.000Z`)) ||
      new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) !== value) throw Error("DAY_INVALID");
}
export function assertCents(value: unknown, allowZero = false): asserts value is number {
  if (!Number.isSafeInteger(value) || (value as number) < (allowZero ? 0 : 1) || (value as number) > 2147483647)
    throw Error("CENTS_INVALID");
}
export function checkedTotalCents(unitCents: number, quantity: number): number {
  assertCents(unitCents);
  if (!Number.isSafeInteger(quantity) || quantity < 1) throw Error("QUANTITY_INVALID");
  const total = unitCents * quantity;
  assertCents(total);
  return total;
}
function assertLimits(limits: Readonly<Record<string, number>>): void {
  if (!limits || typeof limits !== "object" || Array.isArray(limits)) throw Error("LIMITS_INVALID");
  for (const [resource, limit] of Object.entries(limits)) {
    assertServiceCode(resource);
    if (!Number.isSafeInteger(limit) || limit < 0 || limit > 2147483647) throw Error("LIMITS_INVALID");
  }
}
export function validateOffer(offer: CommercialOffer): CommercialOffer {
  assertServiceCode(offer.serviceCode);
  if (!offer.priceVersion || offer.priceVersion.length > 80 || !/^[a-z0-9][a-z0-9._-]*$/i.test(offer.priceVersion)) throw Error("PRICE_VERSION_INVALID");
  if (!offer.name.trim() || offer.name.length > 140 || offer.currency !== "BRL" ||
      !["MONTHLY", "ONE_TIME"].includes(offer.cycle) || typeof offer.sellable !== "boolean" ||
      typeof offer.featureEnabled !== "boolean") throw Error("OFFER_INVALID");
  assertCents(offer.unitCents);
  if (!Number.isSafeInteger(offer.minQuantity) || !Number.isSafeInteger(offer.maxQuantity) ||
      offer.minQuantity < 1 || offer.maxQuantity < offer.minQuantity || offer.maxQuantity > 10000)
    throw Error("QUANTITY_INVALID");
  if (offer.cycle === "MONTHLY" && (offer.minQuantity !== 1 || offer.maxQuantity !== 1)) throw Error("RECURRING_QUANTITY_INVALID");
  checkedTotalCents(offer.unitCents, offer.maxQuantity);
  assertLimits(offer.limits);
  return offer;
}
/** Server-side proposal: persistence must precede presentation/acceptance. */
export function makeQuote(offer: CommercialOffer, args: {
  id: string; storeId: string; quantity: number; issuedOn: string; expiresOn: string;
}): CommercialQuote {
  validateOffer(offer);
  if (!offer.sellable || !offer.featureEnabled) throw Error("NOT_FOR_SALE");
  if (!uuidPattern.test(args.id) || !uuidPattern.test(args.storeId)) throw Error("IDENTITY_INVALID");
  assertDay(args.issuedOn); assertDay(args.expiresOn);
  if (args.expiresOn < args.issuedOn) throw Error("QUOTE_DATES_INVALID");
  if (!Number.isSafeInteger(args.quantity) || args.quantity < offer.minQuantity || args.quantity > offer.maxQuantity)
    throw Error("QUANTITY_INVALID");
  return Object.freeze({id: args.id, storeId: args.storeId, serviceCode: offer.serviceCode,
    priceVersion: offer.priceVersion, currency: "BRL" as const, cycle: offer.cycle,
    quantity: args.quantity, unitCents: offer.unitCents, totalCents: checkedTotalCents(offer.unitCents,args.quantity),
    issuedOn: args.issuedOn, expiresOn: args.expiresOn, limits: Object.freeze({...offer.limits})});
}
/** Quote is loaded from a trusted server repository; requested price never becomes authoritative. */
export function acceptQuote(quote: CommercialQuote, offer: CommercialOffer, input: QuoteAcceptance,
  today: string, requireCurrentVersion = true): CommercialQuote {
  validateOffer(offer); assertDay(today);
  if (input.confirmed !== true || input.quoteId !== quote.id || input.storeId !== quote.storeId ||
      input.expectedTotalCents !== quote.totalCents || input.expectedPriceVersion !== quote.priceVersion)
    throw Error("QUOTE_MISMATCH");
  assertDay(quote.issuedOn); assertDay(quote.expiresOn);
  if (today < quote.issuedOn || today > quote.expiresOn) throw Error("QUOTE_EXPIRED");
  if (quote.serviceCode !== offer.serviceCode || quote.currency !== "BRL" || quote.cycle !== offer.cycle ||
      !offer.sellable || !offer.featureEnabled) throw Error("OFFER_UNAVAILABLE");
  if (requireCurrentVersion && offer.priceVersion !== quote.priceVersion) throw Error("PRICE_STALE");
  if (quote.quantity < 1 || !Number.isSafeInteger(quote.quantity) ||
      quote.totalCents !== checkedTotalCents(quote.unitCents, quote.quantity)) throw Error("QUOTE_MISMATCH");
  assertCents(quote.totalCents);
  return quote;
}
/** Existing active/pending contract must be reconciled; do not silently create a second provider subscription. */
export function makeContractIntent(quote: CommercialQuote, operationKey: string,
  currentContracts: readonly ContractSnapshot[]): CommercialIntent {
  if (!uuidPattern.test(operationKey)) throw Error("OPERATION_KEY_INVALID");
  if (quote.cycle === "MONTHLY" && currentContracts.some(c => c.storeId===quote.storeId &&
      c.serviceCode===quote.serviceCode && c.status!=="canceled")) throw Error("CONTRACT_EXISTS_RECONCILE");
  assertCents(quote.totalCents);
  return Object.freeze({idempotencyKey: operationKey, quoteId:quote.id,storeId:quote.storeId,
    serviceCode:quote.serviceCode,kind:quote.cycle === "MONTHLY" ? "recurring" as const : "one_time" as const,
    currency:"BRL" as const,amountCents:quote.totalCents,priceVersion:quote.priceVersion,
    separateSubscription:quote.cycle === "MONTHLY"});
}
