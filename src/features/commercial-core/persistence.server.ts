/** Commercial persistence adapter. Inject a SERVER-ONLY Supabase service-role client.
 * SQL objects in docs/fundacao/adao/07-commercial-core.pg17.candidate.sql are NOT deployed.
 * Fail closed until the approved SQL marker and caller authorization are available.
 */
import type {AcceptedOperation,AccessGrant,CommercialFinancePort,CommercialIntent,CommercialOffer,CommercialQuote,
 CommercialReadPort,CommercialUsagePort,CommercialWritePort,ContractSnapshot,CoveragePeriod,
 ProviderScope,QuoteAcceptance,ResourceUsage,TrustedCommercialContext,UsageReservation} from './contracts.ts';
import {assertTrustedContext,assertUuid,sameProvider,validateOffer,validateQuote} from './offers.ts';
import type {FinancialObservation} from './coverage.ts';

type DbResult<T>=Readonly<{data:T|null;error:{message:string}|null}>;
type QueryBuilder={select(columns:string):QueryBuilder;eq(column:string,value:string|number|boolean):QueryBuilder;
  maybeSingle():Promise<DbResult<Record<string,unknown>>>;then<TResult1=DbResult<unknown>,TResult2=never>(
  onfulfilled?:((value:DbResult<unknown>)=>TResult1|PromiseLike<TResult1>)|null,
  onrejected?:((reason:unknown)=>TResult2|PromiseLike<TResult2>)|null):Promise<TResult1|TResult2>};
export interface CommercialDbClient {
  from(name:string):QueryBuilder;
  rpc<T=unknown>(name:string,params:Record<string,unknown>):Promise<DbResult<T>>;
}
function requireData<T>(result:DbResult<T>,errorCode:string):T {
 if(result.error||result.data===null)throw Error(errorCode);return result.data;
}
function verifyRow(row:Record<string,unknown>,storeId:string,provider:ProviderScope){
 if(row.store_id!==storeId||row.provider_environment!==provider.environment)throw Error('COMMERCIAL_TENANT_SCOPE_MISMATCH');
}
function record(x:unknown):Record<string,unknown> {if(!x||typeof x!=='object'||Array.isArray(x))throw Error('COMMERCIAL_ROW_INVALID');return x as Record<string,unknown>;}
function rows(x:unknown):Record<string,unknown>[] {if(!Array.isArray(x))throw Error('COMMERCIAL_ROWS_INVALID');return x.map(record);}

/** All tenant identity is taken from authorized server context, never request body. */
export class CommercialPostgresReadAdapter implements CommercialReadPort {
 constructor(db:CommercialDbClient,provider:ProviderScope){this.db=db;this.provider=provider;}
 private readonly db:CommercialDbClient;private readonly provider:ProviderScope;
 async loadOfferById(offerId:string):Promise<CommercialOffer|null>{
  assertUuid(offerId);
  const r=await this.db.rpc<Record<string,unknown>>('commercial_read_offer',{p_offer:offerId});
  if(r.error)throw Error('COMMERCIAL_OFFER_READ_FAILED');
  if(!r.data)return null;
  const x=r.data;
  return validateOffer({id:String(x.id),serviceCode:String(x.service_code),priceVersion:String(x.price_version),
    name:String(x.label),currency:x.currency as 'BRL',cycle:x.cycle as CommercialOffer['cycle'],
    unitCents:Number(x.unit_cents),minQuantity:Number(x.min_quantity),maxQuantity:Number(x.max_quantity),
    sellable:x.sellable===true,featureEnabled:x.feature_enabled===true,
    limits:x.limits as CommercialOffer['limits']});
 }
 async loadQuoteById(ctx:TrustedCommercialContext,id:string):Promise<{quote:CommercialQuote;integrityVerified:true}|null>{
  assertTrustedContext(ctx);assertUuid(id);
  if(!sameProvider(ctx.provider,this.provider))throw Error('COMMERCIAL_PROVIDER_SCOPE_MISMATCH');
  const r=await this.db.rpc<Record<string,unknown>>('commercial_read_quote',{p_quote:id,p_store:ctx.storeId,
    p_actor:ctx.actorId,p_environment:ctx.provider.environment,p_account:ctx.provider.accountId});
  if(r.error)throw Error('COMMERCIAL_QUOTE_READ_FAILED');if(!r.data)return null;
  const x=r.data;
  const q=validateQuote({id:String(x.id),storeId:String(x.store_id),actorId:String(x.actor_id),
    offerId:String(x.offer_id),provider:ctx.provider,serviceCode:String(x.service_code),priceVersion:String(x.price_version),
    currency:x.currency as 'BRL',cycle:x.cycle as CommercialQuote['cycle'],quantity:Number(x.quantity),
    unitCents:Number(x.unit_cents),totalCents:Number(x.total_cents),issuedOn:String(x.issued_on),
    expiresOn:String(x.expires_on),limits:x.limits as CommercialQuote['limits']});
  const offer=await this.loadOfferById(q.offerId);
  if(!offer||offer.serviceCode!==q.serviceCode||offer.priceVersion!==q.priceVersion||offer.unitCents!==q.unitCents||
   JSON.stringify(offer.limits,Object.keys(offer.limits).sort())!==JSON.stringify(q.limits,Object.keys(q.limits).sort()))throw Error('COMMERCIAL_QUOTE_INTEGRITY_FAILED');
  return {quote:q,integrityVerified:true};
 }
 async loadContracts(storeId:string,provider:ProviderScope):Promise<readonly ContractSnapshot[]>{
  if(!sameProvider(provider,this.provider))throw Error('COMMERCIAL_PROVIDER_SCOPE_MISMATCH');
  const account=requireData(await this.db.rpc<boolean>('commercial_verify_account',{
    p_environment:provider.environment,p_account:provider.accountId}),'COMMERCIAL_ACCOUNT_UNVERIFIED');
  if(account!==true)throw Error('COMMERCIAL_ACCOUNT_UNVERIFIED');
  const r=await this.db.from('subscriptions').select('*').eq('store_id',storeId).eq('provider_environment',provider.environment);
  const records=rows(requireData(r,'COMMERCIAL_CONTRACT_READ_FAILED'));
  return records.map(x=>{
   verifyRow(x,storeId,provider);
   // This account has been checked against Roberto's authoritative (environment,account) registry.
   // The existing subscriptions row has only provider_environment; never fabricate account_id.
   return {id:String(x.id),storeId,serviceCode:String(x.kind),provider,status:x.status as ContractSnapshot['status'],
    financialState:(x.financial_state??'pending') as ContractSnapshot['financialState'],cycle:x.cycle as ContractSnapshot['cycle'],
    contractedCents:Number(x.monthly_cents),priceVersion:String(x.price_version??'legacy-unverified'),
    providerId:x.provider_id?String(x.provider_id):null,paidUntil:x.paid_until?String(x.paid_until):null,
    cancellationRequestedAt:x.cancellation_requested_at?String(x.cancellation_requested_at):null,
    renewalDisabledAt:x.cancel_at_period_end?String(x.cancellation_requested_at??'legacy'):null,
    cancellationEffectiveOn:x.canceled_at?String(x.canceled_at).slice(0,10):null,
    administrativeSuspended:x.administrative_suspended===true,delinquent:x.status==='late',
    graceThrough:x.grace_until?String(x.grace_until):null,renewalDueOn:x.renewal_due_on?String(x.renewal_due_on):null,
    limits: {} /* hydrated only from reconciled terms via future adapter; never guessed */};
  });
 }
 async loadCoverage(storeId:string,provider:ProviderScope):Promise<readonly CoveragePeriod[]>{
  if(!sameProvider(provider,this.provider))throw Error('COMMERCIAL_PROVIDER_SCOPE_MISMATCH');
  const r=await this.db.rpc<Record<string,unknown>[]>('commercial_read_coverage',{
    p_store:storeId,p_environment:provider.environment,p_account:provider.accountId});
  return rows(requireData(r,'COMMERCIAL_COVERAGE_READ_FAILED')).map(x=>({contractId:String(x.contract_id),storeId,provider,
   chargeId:String(x.charge_id),startOn:String(x.start_on),endExclusive:String(x.end_exclusive),
   financialState:'pending',disposition:'review',evidenceVerified:false}));
 }
 async loadFinancialObservations(storeId:string,provider:ProviderScope):Promise<readonly FinancialObservation[]>{
  // SQL read projection requires a tenant-scoped RPC joining coverage and latest observations;
  // the SQL candidate intentionally denies access until the authoritative finance adapter exists.
  if(!sameProvider(provider,this.provider))throw Error('COMMERCIAL_PROVIDER_SCOPE_MISMATCH');
  return requireData(await this.db.rpc<FinancialObservation[]>('commercial_read_observations',{
    p_store:storeId,p_environment:provider.environment,p_account:provider.accountId}),
   'COMMERCIAL_FINANCE_PROJECTION_UNAVAILABLE');
 }
 async verifyLegacyPaidUntil():Promise<boolean>{return false;}
 async loadGrants(storeId:string,provider:ProviderScope):Promise<readonly AccessGrant[]>{
  if(!sameProvider(provider,this.provider))throw Error('COMMERCIAL_PROVIDER_SCOPE_MISMATCH');
  return requireData(await this.db.rpc<AccessGrant[]>('commercial_read_grants',{
    p_store:storeId,p_environment:provider.environment,p_account:provider.accountId}),
   'COMMERCIAL_GRANTS_UNAVAILABLE');
 }
 async loadUsage(storeId:string,provider:ProviderScope):Promise<readonly ResourceUsage[]>{
  if(!sameProvider(provider,this.provider))throw Error('COMMERCIAL_PROVIDER_SCOPE_MISMATCH');
  return requireData(await this.db.rpc<ResourceUsage[]>('commercial_read_usage',{
    p_store:storeId,p_environment:provider.environment,p_account:provider.accountId}),
   'COMMERCIAL_METER_UNAVAILABLE');
 }
}

/** Writes are a single SQL RPC; never split quote acceptance into JS reads/writes. */
export class CommercialPostgresWriteAdapter implements CommercialWritePort {
 constructor(db:CommercialDbClient){this.db=db;}
 private readonly db:CommercialDbClient;
 async acceptQuoteAtomic(ctx:TrustedCommercialContext,input:QuoteAcceptance,at:string):Promise<AcceptedOperation>{
  assertTrustedContext(ctx);assertUuid(input.operationId);assertUuid(input.quoteId);
  const result=requireData(await this.db.rpc<{operationId:string;reused:boolean;state:AcceptedOperation['state'];quoteId:string}>(
   'commercial_accept_quote', {p_store:ctx.storeId,p_actor:ctx.actorId,p_environment:ctx.provider.environment,
    p_account:ctx.provider.accountId,p_quote:input.quoteId,p_operation:input.operationId,p_price_version:input.expectedPriceVersion,
    p_expected_cents:input.expectedTotalCents,p_at:at}), 'COMMERCIAL_ACCEPT_FAILED');
  // A server-only post-transaction read maps the immutable quote/operation to financial intent.
  const data=requireData(await this.db.rpc<AcceptedOperation>('commercial_read_operation',{
    p_store:ctx.storeId,p_actor:ctx.actorId,p_environment:ctx.provider.environment,
    p_account:ctx.provider.accountId,p_operation:result.operationId}), 'COMMERCIAL_OPERATION_UNAVAILABLE');
  if(data.operationId!==result.operationId||data.storeId!==ctx.storeId||data.actorId!==ctx.actorId||
   !sameProvider(data.provider,ctx.provider)||data.intent.quoteId!==input.quoteId)throw Error('COMMERCIAL_OPERATION_SCOPE_MISMATCH');
  return data;
 }
 async findAcceptedByIdempotency(ctx:TrustedCommercialContext,key:string):Promise<AcceptedOperation|null>{
  assertTrustedContext(ctx);assertUuid(key);
  const result=await this.db.rpc<AcceptedOperation|null>('commercial_read_operation',{
   p_store:ctx.storeId,p_actor:ctx.actorId,p_environment:ctx.provider.environment,
   p_account:ctx.provider.accountId,p_operation:key});
  if(result.error)throw Error('COMMERCIAL_OPERATION_READ_FAILED');return result.data;
 }
 async reserveAcceptedOperation():Promise<AcceptedOperation>{throw Error('USE_ATOMIC_ACCEPT_QUOTE');}
}

/** No independent Asaas client: Roberto provides this adapter after contract alignment. */
export function bridgeRobertoFinance(finance:CommercialFinancePort):CommercialFinancePort{return finance;}

export class CommercialPostgresUsageAdapter implements CommercialUsagePort {
 constructor(db:CommercialDbClient,actorId:string){this.db=db;this.actorId=actorId;}
 private readonly db:CommercialDbClient;private readonly actorId:string;
 async reserveAtomic(input:UsageReservation){
  assertUuid(this.actorId);assertUuid(input.operationId);
  if(input.resource!=='products'||!input.contractId)throw Error('COMMERCIAL_METER_NOT_INTEGRATED');
  const result=requireData(await this.db.rpc<{reservationId:string;usedAfter:number;reused:boolean}>(
   'commercial_reserve_product_creation',{
    p_store:input.storeId,p_actor:this.actorId,p_environment:input.provider.environment,
    p_account:input.provider.accountId,p_operation:input.operationId,p_quantity:input.requestedQuantity}),
   'COMMERCIAL_USAGE_RESERVE_FAILED');
  return result;
 }
 async commitAtomic():Promise<void>{throw Error('COMMIT_WITH_RESOURCE_TRANSACTION_REQUIRED');}
 async releaseAtomic():Promise<void>{throw Error('RELEASE_REQUIRES_APPROVED_TRANSACTION');}
}
