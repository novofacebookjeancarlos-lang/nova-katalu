import type {AcceptedOperation,CommercialFinancePort,CommercialIntent,CommercialReadPort,CommercialWritePort,
 QuoteAcceptance,TrustedCommercialContext,AccessDecision,CommercialAction,ProviderScope,CommercialUsagePort,UsageReservation} from './contracts.ts';
import {acceptQuote,acceptanceFingerprint,assertTrustedContext,assertUuid,makeContractIntent,sameProvider} from './offers.ts';
import {evaluateAccess} from './entitlements.ts';
import type {AccessRequest} from './entitlements.ts';

export type CommercialAdapters=Readonly<{read:CommercialReadPort;write:CommercialWritePort;finance:CommercialFinancePort}>;
export type AcceptResult=Readonly<{operationId:string;state:'pending'|'reconciling'|'confirmed';intent:CommercialIntent;reused:boolean}>;
/** Browser never passes quotes/contracts/provider scope: all come from authorized adapters. */
export async function acceptCommercialQuote(context:TrustedCommercialContext,input:QuoteAcceptance,
 today:string,adapters:CommercialAdapters):Promise<AcceptResult>{
  assertTrustedContext(context);assertUuid(input.operationId);
  const fingerprint=acceptanceFingerprint(context,input);
  // Persistent adapter owns quote-level uniqueness and recovers ANY prior operation key.
  // Do not run the in-memory fingerprint recovery before the atomic database RPC.
  if(adapters.write.acceptQuoteAtomic){
    const accepted=await adapters.write.acceptQuoteAtomic(context,input,`${today}T12:00:00Z`);
    if(accepted.storeId!==context.storeId||accepted.actorId!==context.actorId||
      !sameProvider(accepted.provider,context.provider)||accepted.intent.quoteId!==input.quoteId)
      throw Error('RESERVATION_SCOPE_MISMATCH');
    const result=await adapters.finance.prepareIntent(accepted.intent);
    return {operationId:accepted.operationId,state:result.state,intent:accepted.intent,
      reused:accepted.operationId!==input.operationId||accepted.state!=='reserved'};
  }
  // Recovery FIRST: a previously accepted immutable price survives subsequent offer revisions.
  const old=await adapters.write.findAcceptedByIdempotency(context,input.operationId);
  if(old){
    if(old.requestFingerprint!==fingerprint||old.storeId!==context.storeId||old.actorId!==context.actorId||
      !sameProvider(old.provider,context.provider))throw Error('IDEMPOTENCY_CONFLICT');
    const status=await adapters.finance.prepareIntent(old.intent);
    return {operationId:old.operationId,state:status.state,intent:old.intent,reused:true};
  }
  const stored=await adapters.read.loadQuoteById(context,input.quoteId);
  if(!stored||stored.integrityVerified!==true)throw Error('QUOTE_NOT_FOUND_OR_UNVERIFIED');
  const offer=await adapters.read.loadOfferById(stored.quote.offerId);
  if(!offer)throw Error('OFFER_NOT_FOUND');
  const quote=acceptQuote(stored.quote,offer,input,context,today);
  const contracts=await adapters.read.loadContracts(context.storeId,context.provider);
  const intent=makeContractIntent(quote,input.operationId,contracts,today);
  // DB must make contract selection and reservation atomic; snapshot is only preflight.
  const persisted=await adapters.write.reserveAcceptedOperation(context,intent,fingerprint);
  if(persisted.requestFingerprint!==fingerprint||persisted.operationId!==intent.operationId||
     !sameProvider(persisted.provider,context.provider))throw Error('RESERVATION_CORRUPTED');
  const response=await adapters.finance.prepareIntent(persisted.intent);
  return {operationId:persisted.operationId,state:response.state,intent:persisted.intent,
    reused:persisted.state!=='reserved'};
}

/** Assemble an access decision only from server-owned, scope-validated snapshots. */
export async function readCommercialAccess(context:TrustedCommercialContext,serviceCode:string,action:CommercialAction,
 options:{today:string;featureEnabled:boolean;baseAccessAllowed:boolean;needsBasePlan:boolean;resource?:string;
 requestedQuantity?:number;pending?:AccessRequest['pending'];legacyPaidUntilVerified?:boolean},
 read:CommercialReadPort):Promise<AccessDecision>{
  assertTrustedContext(context);
  const [contracts,coverage,grants,usage]=await Promise.all([
    read.loadContracts(context.storeId,context.provider),read.loadCoverage(context.storeId,context.provider),
    read.loadGrants(context.storeId,context.provider),read.loadUsage(context.storeId,context.provider)]);
  const observations=read.loadFinancialObservations?await read.loadFinancialObservations(context.storeId,context.provider):[];
  const verifiedLegacyContracts: string[]=[];
  if(read.verifyLegacyPaidUntil){for(const c of contracts){if(await read.verifyLegacyPaidUntil(context.storeId,c.id,context.provider))verifiedLegacyContracts.push(c.id);}}
  return evaluateAccess({...options,storeId:context.storeId,provider:context.provider,serviceCode,
    action,contracts,coverage,grants,usage,financialObservations:observations,verifiedLegacyContracts});
}

/** Atomicity is required at adapter/storage boundary; no in-memory read+update guarantee. */
export async function reserveCommercialUsage(context:TrustedCommercialContext,decision:AccessDecision,
  input:{operationId:string;resource:string;requestedQuantity:number},port:CommercialUsagePort){
  assertTrustedContext(context);assertUuid(input.operationId);
  if(!decision.allowed||(!decision.contractId&&!decision.grantId))throw Error('USAGE_ACCESS_REQUIRED');
  if(decision.storeId!==context.storeId||!sameProvider(decision.provider,context.provider)||
     decision.resource!==input.resource||!['create','consume','update'].includes(decision.action))
    throw Error('USAGE_DECISION_SCOPE_MISMATCH');
  if(input.requestedQuantity!==decision.requestedQuantity||!Number.isSafeInteger(input.requestedQuantity)||
     input.requestedQuantity<1||decision.limit===null)throw Error('USAGE_RESERVATION_INVALID');
  const reservation:UsageReservation={operationId:input.operationId,storeId:context.storeId,
    provider:context.provider,contractId:decision.contractId,grantId:decision.grantId,resource:input.resource,
    requestedQuantity:input.requestedQuantity,limit:decision.limit};
  return port.reserveAtomic(reservation);
}

/** Server-side quote issuance; SQL loads current version and independently
 * rechecks ownership, feature switches and money. No amount accepted from client.
 */
export async function issueCommercialQuote(context:TrustedCommercialContext,input:{offerId:string;quantity:number;expiresOn:string},
 write:CommercialWritePort){
 assertTrustedContext(context);assertUuid(input.offerId);
 if(!write.createQuoteAtomic)throw Error('COMMERCIAL_QUOTE_PERSISTENCE_UNAVAILABLE');
 return write.createQuoteAtomic(context,input.offerId,input.quantity,input.expiresOn);
}
/** A status refresh never issues a new Asaas payment and never alters contracts. */
export async function recoverCommercialOperation(context:TrustedCommercialContext,operationId:string,
 write:CommercialWritePort,finance:CommercialFinancePort){
 assertTrustedContext(context);assertUuid(operationId);
 const operation=await write.findAcceptedByIdempotency(context,operationId);
 if(!operation)return null;
 if(operation.storeId!==context.storeId||operation.actorId!==context.actorId||
  !sameProvider(operation.provider,context.provider))throw Error('COMMERCIAL_OPERATION_SCOPE_MISMATCH');
 return {operation,financial:await finance.prepareIntent(operation.intent)};
}
