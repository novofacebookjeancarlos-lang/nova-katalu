/** Server-only PostgreSQL adapters. RPC names require the APPROVED candidate SQL.
 * These adapters never read from the browser, call Asaas or mutate billing_charges.
 * Security and atomicity are enforced by SQL; this module validates the boundary.
 */
import type {AcceptedOperation,AccessGrant,CommercialIntent,CommercialOffer,CommercialQuote,
 CommercialReadPort,CommercialUsagePort,CommercialWritePort,ContractSnapshot,CoveragePeriod,
 ProviderScope,QuoteAcceptance,ResourceUsage,TrustedCommercialContext,UsageReservation} from './contracts.ts';
import {assertTrustedContext,assertUuid,assertDay,sameProvider,validateOffer,validateQuote} from './offers.ts';
import type {FinancialObservation} from './coverage.ts';

type DbResult<T>=Readonly<{data:T|null;error:{message:string}|null}>;
export interface CommercialDbClient {
 rpc<T=unknown>(name:string,params:Record<string,unknown>):Promise<DbResult<T>>;
}
function requireData<T>(result:DbResult<T>,code:string):T {
 if(result.error||result.data===null)throw Error(code);return result.data;
}
function object(value:unknown):Record<string,unknown>{
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('COMMERCIAL_RESPONSE_INVALID');
 return value as Record<string,unknown>;
}
function array(value:unknown):Record<string,unknown>[] {
 if(!Array.isArray(value))throw Error('COMMERCIAL_RESPONSE_INVALID');return value.map(object);
}
function scoped(storeId:string,provider:ProviderScope,row:Record<string,unknown>){
 const p=object(row.provider);
 if(row.storeId!==storeId||!sameProvider(p as ProviderScope,provider))throw Error('COMMERCIAL_RESPONSE_SCOPE_MISMATCH');
}
function readOffer(row:Record<string,unknown>):CommercialOffer{
 return validateOffer({id:row.id as string,serviceCode:row.service_code as string,priceVersion:row.price_version as string,
  name:row.label as string,currency:row.currency as 'BRL',cycle:row.cycle as CommercialOffer['cycle'],
  unitCents:row.unit_cents as number,minQuantity:row.min_quantity as number,maxQuantity:row.max_quantity as number,
  sellable:row.sellable===true,featureEnabled:row.feature_enabled===true,limits:row.limits as CommercialOffer['limits']});
}
/** Caller provides a trusted, tenant-authorized server context; SQL authenticates it again. */
export class CommercialPostgresReadAdapter implements CommercialReadPort {
 private readonly db:CommercialDbClient;private readonly provider:ProviderScope;
 constructor(db:CommercialDbClient,provider:ProviderScope){this.db=db;this.provider=provider;}
 async loadOfferById(offerId:string):Promise<CommercialOffer|null>{
  assertUuid(offerId);
  const r=await this.db.rpc<Record<string,unknown>>('commercial_read_offer',{p_offer:offerId});
  if(r.error)throw Error('COMMERCIAL_OFFER_READ_FAILED');return r.data?readOffer(object(r.data)):null;
 }
 async loadQuoteById(ctx:TrustedCommercialContext,id:string):Promise<{quote:CommercialQuote;integrityVerified:true}|null>{
  assertTrustedContext(ctx);assertUuid(id);this.assertProvider(ctx.provider);
  const r=await this.db.rpc<Record<string,unknown>>('commercial_read_quote',{
   p_quote:id,p_store:ctx.storeId,p_actor:ctx.actorId,p_environment:ctx.provider.environment,p_account:ctx.provider.accountId});
  if(r.error)throw Error('COMMERCIAL_QUOTE_READ_FAILED');if(!r.data)return null;
  const x=object(r.data);
  const q=validateQuote({id:x.id as string,storeId:x.store_id as string,actorId:x.actor_id as string,
   offerId:x.offer_id as string,provider:ctx.provider,serviceCode:x.service_code as string,
   priceVersion:x.price_version as string,currency:x.currency as 'BRL',cycle:x.cycle as CommercialQuote['cycle'],
   quantity:x.quantity as number,unitCents:x.unit_cents as number,totalCents:x.total_cents as number,
   issuedOn:x.issued_on as string,expiresOn:x.expires_on as string,limits:x.limits as CommercialQuote['limits']});
  if(q.storeId!==ctx.storeId||q.actorId!==ctx.actorId||q.id!==id)throw Error('COMMERCIAL_QUOTE_SCOPE_MISMATCH');
  // Read the immutable offer version, not merely a current price. Availability may change independently.
  const offer=await this.loadOfferById(q.offerId);
  if(!offer||offer.serviceCode!==q.serviceCode||offer.priceVersion!==q.priceVersion||
   offer.currency!==q.currency||offer.cycle!==q.cycle||offer.unitCents!==q.unitCents||
   JSON.stringify(Object.entries(offer.limits).sort())!==JSON.stringify(Object.entries(q.limits).sort()))
    throw Error('COMMERCIAL_QUOTE_INTEGRITY_FAILED');
  return {quote:q,integrityVerified:true};
 }
 private assertProvider(provider:ProviderScope){if(!sameProvider(provider,this.provider))throw Error('COMMERCIAL_PROVIDER_SCOPE_MISMATCH');}
 async loadContracts(storeId:string,provider:ProviderScope):Promise<readonly ContractSnapshot[]>{
  this.assertProvider(provider);assertUuid(storeId);
  const r=await this.db.rpc<ContractSnapshot[]>('commercial_read_contracts',{
   p_store:storeId,p_environment:provider.environment,p_account:provider.accountId});
  const contracts=array(requireData(r,'COMMERCIAL_CONTRACT_READ_FAILED'));
  return contracts.map(row=>{
   scoped(storeId,provider,row);
   const c=row as unknown as ContractSnapshot;
   assertUuid(c.id);if(!c.serviceCode||!c.status||!c.cycle||!c.limits)throw Error('COMMERCIAL_CONTRACT_INVALID');
   return c;
  });
 }
 async loadCoverage(storeId:string,provider:ProviderScope):Promise<readonly CoveragePeriod[]>{
  this.assertProvider(provider);assertUuid(storeId);
  const r=await this.db.rpc<CoveragePeriod[]>('commercial_read_coverage',{
   p_store:storeId,p_environment:provider.environment,p_account:provider.accountId});
  return array(requireData(r,'COMMERCIAL_COVERAGE_READ_FAILED')).map(row=>{
   scoped(storeId,provider,row);
   const p=row as unknown as CoveragePeriod;
   if(p.evidenceVerified!==true||!p.chargeId||!p.contractId)throw Error('COMMERCIAL_COVERAGE_UNVERIFIED');
   assertDay(p.startOn);assertDay(p.endExclusive);
   return p;
  });
 }
 async loadFinancialObservations(storeId:string,provider:ProviderScope):Promise<readonly FinancialObservation[]>{
  this.assertProvider(provider);assertUuid(storeId);
  const r=await this.db.rpc<FinancialObservation[]>('commercial_read_observations',{
   p_store:storeId,p_environment:provider.environment,p_account:provider.accountId});
  return array(requireData(r,'COMMERCIAL_FINANCE_PROJECTION_UNAVAILABLE')).map(row=>{
   scoped(storeId,provider,row);if(row.evidenceVerified!==true)throw Error('COMMERCIAL_FINANCE_UNVERIFIED');
   return row as unknown as FinancialObservation;
  });
 }
 async verifyLegacyPaidUntil(storeId:string,contractId:string,provider:ProviderScope):Promise<boolean>{
  this.assertProvider(provider);assertUuid(storeId);assertUuid(contractId);
  const result=await this.db.rpc<boolean>('commercial_verify_legacy_contract',{
   p_store:storeId,p_contract:contractId,p_environment:provider.environment,p_account:provider.accountId});
  if(result.error)throw Error('COMMERCIAL_LEGACY_VERIFICATION_FAILED');return result.data===true;
 }
 async loadGrants(storeId:string,provider:ProviderScope):Promise<readonly AccessGrant[]>{
  this.assertProvider(provider);assertUuid(storeId);
  const r=await this.db.rpc<AccessGrant[]>('commercial_read_grants',{
   p_store:storeId,p_environment:provider.environment,p_account:provider.accountId});
  return array(requireData(r,'COMMERCIAL_GRANTS_UNAVAILABLE')).map(row=>{
   scoped(storeId,provider,row);return row as unknown as AccessGrant;
  });
 }
 async loadUsage(storeId:string,provider:ProviderScope):Promise<readonly ResourceUsage[]>{
  this.assertProvider(provider);assertUuid(storeId);
  const r=await this.db.rpc<ResourceUsage[]>('commercial_read_usage',{
   p_store:storeId,p_environment:provider.environment,p_account:provider.accountId});
  return array(requireData(r,'COMMERCIAL_METER_UNAVAILABLE')).map(row=>{
   scoped(storeId,provider,row);
   if(!Number.isSafeInteger(row.used)||Number(row.used)<0||typeof row.version!=='string')throw Error('COMMERCIAL_METER_INVALID');
   return row as unknown as ResourceUsage;
  });
 }
}

/** Mutations are ONE database RPC each. The SQL serializes the quote/operation row and rechecks auth. */
export class CommercialPostgresWriteAdapter implements CommercialWritePort {
 private readonly db:CommercialDbClient;
 constructor(db:CommercialDbClient){this.db=db;}
 async createQuoteAtomic(ctx:TrustedCommercialContext,offerId:string,quantity:number,expiresOn:string):Promise<CommercialQuote>{
  assertTrustedContext(ctx);assertUuid(offerId);assertDay(expiresOn);
  if(!Number.isSafeInteger(quantity)||quantity<1||quantity>10000)throw Error('COMMERCIAL_QUANTITY_INVALID');
  const row=requireData(await this.db.rpc<{quoteId:string}>('commercial_create_quote',{
   p_store:ctx.storeId,p_actor:ctx.actorId,p_environment:ctx.provider.environment,
   p_account:ctx.provider.accountId,p_offer:offerId,p_quantity:quantity,p_expires_on:expiresOn}),
   'COMMERCIAL_QUOTE_CREATE_FAILED');
  assertUuid(row.quoteId);
  const read=new CommercialPostgresReadAdapter(this.db,ctx.provider);
  const stored=await read.loadQuoteById(ctx,row.quoteId);
  if(!stored||stored.quote.offerId!==offerId||stored.quote.quantity!==quantity)throw Error('COMMERCIAL_QUOTE_CREATE_INCONSISTENT');
  return stored.quote;
 }
 async acceptQuoteAtomic(ctx:TrustedCommercialContext,input:QuoteAcceptance,at:string):Promise<AcceptedOperation>{
  assertTrustedContext(ctx);assertUuid(input.operationId);assertUuid(input.quoteId);
  const result=requireData(await this.db.rpc<{operationId:string;reused:boolean}>('commercial_accept_quote',{
   p_store:ctx.storeId,p_actor:ctx.actorId,p_environment:ctx.provider.environment,
   p_account:ctx.provider.accountId,p_quote:input.quoteId,p_operation:input.operationId,
   p_price_version:input.expectedPriceVersion,p_expected_cents:input.expectedTotalCents,p_at:at}),
   'COMMERCIAL_ACCEPT_FAILED');
  return {...await this.mustReadOperation(ctx,result.operationId,input.quoteId),reused:result.reused};
 }
 private async mustReadOperation(ctx:TrustedCommercialContext,id:string,quoteId?:string):Promise<AcceptedOperation>{
  assertUuid(id);
  const op=requireData(await this.db.rpc<AcceptedOperation>('commercial_read_operation',{
   p_store:ctx.storeId,p_actor:ctx.actorId,p_environment:ctx.provider.environment,
   p_account:ctx.provider.accountId,p_operation:id}),'COMMERCIAL_OPERATION_UNAVAILABLE');
  if(op.operationId!==id||op.storeId!==ctx.storeId||op.actorId!==ctx.actorId||
   !sameProvider(op.provider,ctx.provider)||(quoteId!==undefined&&op.intent.quoteId!==quoteId))
   throw Error('COMMERCIAL_OPERATION_SCOPE_MISMATCH');
  return op;
 }
 /** Bind finance-confirmed historical contract with source job and account. */
 async bindVerifiedContract(ctx:TrustedCommercialContext,contractId:string,sourceJobId:number):Promise<void>{
  assertTrustedContext(ctx);assertUuid(contractId);
  if(!Number.isSafeInteger(sourceJobId)||sourceJobId<1)throw Error('COMMERCIAL_JOB_ID_INVALID');
  const saved=requireData(await this.db.rpc<boolean>('commercial_bind_verified_contract',{
   p_contract:contractId,p_job:sourceJobId,p_store:ctx.storeId,
   p_environment:ctx.provider.environment,p_account:ctx.provider.accountId
  }),'COMMERCIAL_CONTRACT_BINDING_FAILED');
  if(saved!==true)throw Error('COMMERCIAL_CONTRACT_BINDING_REJECTED');
 }
 async findAcceptedByIdempotency(ctx:TrustedCommercialContext,key:string):Promise<AcceptedOperation|null>{
  assertTrustedContext(ctx);assertUuid(key);
  const result=await this.db.rpc<AcceptedOperation>('commercial_read_operation',{
   p_store:ctx.storeId,p_actor:ctx.actorId,p_environment:ctx.provider.environment,
   p_account:ctx.provider.accountId,p_operation:key});
  if(result.error)throw Error('COMMERCIAL_OPERATION_READ_FAILED');
  return result.data?this.mustReadOperation(ctx,result.data.operationId):null;
 }
 async transitionOperationAtomic(ctx:TrustedCommercialContext,id:string,expected:AcceptedOperation['state'],
  next:AcceptedOperation['state'],evidenceId:string|null):Promise<AcceptedOperation>{
  assertTrustedContext(ctx);assertUuid(id);
  const status=requireData(await this.db.rpc<boolean>('commercial_transition_operation',{
   p_store:ctx.storeId,p_actor:ctx.actorId,p_environment:ctx.provider.environment,p_account:ctx.provider.accountId,
   p_operation:id,p_expected:expected,p_next:next,p_evidence:evidenceId}), 'COMMERCIAL_OPERATION_TRANSITION_FAILED');
  if(status!==true)throw Error('COMMERCIAL_OPERATION_TRANSITION_REJECTED');
  return this.mustReadOperation(ctx,id);
 }
}

/** Felipe calls this from the merchant's authorized Supabase session, not service-role.
 * One RPC atomically reserves capacity, saves a product and confirms one quota unit. */
export class CommercialAtomicProductAdapter {
 private readonly db:CommercialDbClient;
 constructor(db:CommercialDbClient){this.db=db;}
 async save(input:{storeId:string;actorId:string;productId:string;categoryId:string|null;name:string;description:string;
  priceCents:number;photos:string[];options:unknown;sku:string|null;barcode:string|null;
  promotionalCents:number|null;costCents:number|null;operationId:string;create:boolean}){
  assertUuid(input.storeId);assertUuid(input.actorId);assertUuid(input.productId);assertUuid(input.operationId);
  return requireData(await this.db.rpc<{productId:string;created:boolean;reused:boolean;reservationId?:string}>(
   'commercial_save_catalog_product_atomic',{
    p_store:input.storeId,p_actor:input.actorId,p_product:input.productId,p_category:input.categoryId,
    p_name:input.name,p_description:input.description,p_price:input.priceCents,
    p_photos:input.photos,p_options:input.options,p_sku:input.sku,p_barcode:input.barcode,
    p_promotional:input.promotionalCents,p_cost:input.costCents,
    p_operation:input.operationId,p_create:input.create}), 'COMMERCIAL_PRODUCT_SAVE_FAILED');
 }
}

export class CommercialPostgresUsageAdapter implements CommercialUsagePort {
 private readonly db:CommercialDbClient;private readonly actorId:string;
 constructor(db:CommercialDbClient,actorId:string){this.db=db;this.actorId=actorId;}
 async reserveAtomic(_input:UsageReservation):Promise<{reservationId:string;usedAfter:number;reused:boolean}>{
  throw Error('COMMERCIAL_USE_ATOMIC_PRODUCT_SAVE');
 }
 async commitAtomic(_reservationId:string,_operationId:string,_resourceId?:string):Promise<void>{
  throw Error('COMMERCIAL_USE_ATOMIC_PRODUCT_SAVE');
 }
 async releaseAtomic(reservationId:string,operationId:string):Promise<void>{
  assertUuid(reservationId);assertUuid(operationId);
  const data=requireData(await this.db.rpc<boolean>('commercial_release_usage',{
   p_reservation:reservationId,p_operation:operationId,p_actor:this.actorId}),
   'COMMERCIAL_USAGE_RELEASE_FAILED');
  if(data!==true)throw Error('COMMERCIAL_USAGE_RELEASE_REJECTED');
 }
}
