import type {AcceptedOperation,CommercialFinancePort,CommercialIntent,CommercialReadPort,CommercialWritePort,
 QuoteAcceptance,TrustedCommercialContext,AccessDecision,CommercialAction,ProviderScope,CommercialUsagePort,UsageReservation} from './contracts.ts';
import {assertTrustedContext,assertUuid,sameProvider} from './offers.ts';
import {evaluateAccess} from './entitlements.ts';
import type {AccessRequest} from './entitlements.ts';

export type CommercialAdapters=Readonly<{read:CommercialReadPort;write:CommercialWritePort;finance:CommercialFinancePort}>;
export type AcceptResult=Readonly<{operationId:string;state:'pending'|'reconciling'|'confirmed';intent:CommercialIntent;reused:boolean}>;
/** Browser never passes quotes/contracts/provider scope: all come from authorized adapters. */
export async function acceptCommercialQuote(context:TrustedCommercialContext,input:QuoteAcceptance,
 today:string,adapters:CommercialAdapters):Promise<AcceptResult>{
  assertTrustedContext(context);assertUuid(input.operationId);
  const accepted=await adapters.write.acceptQuoteAtomic(context,input,`${today}T12:00:00Z`);
  if(accepted.storeId!==context.storeId||accepted.actorId!==context.actorId||
    !sameProvider(accepted.provider,context.provider)||accepted.intent.quoteId!==input.quoteId)
    throw Error('RESERVATION_SCOPE_MISMATCH');
  const result=await adapters.finance.prepareIntent(accepted.intent);
  if(result.operationId!==accepted.operationId)throw Error('FINANCE_OPERATION_MISMATCH');
  return {operationId:accepted.operationId,state:result.state,intent:accepted.intent,
    reused:accepted.reused===true||accepted.operationId!==input.operationId||accepted.state!=='reserved'};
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
 if(!finance.recoverIntent)throw Error('COMMERCIAL_RECOVERY_UNAVAILABLE');
 return {operation,financial:await finance.recoverIntent(operation.intent)};
}
