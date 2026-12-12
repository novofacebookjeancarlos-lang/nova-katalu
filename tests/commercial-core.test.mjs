import test from 'node:test';
import assert from 'node:assert/strict';
import {validateOffer,validateQuote,makeQuote,acceptQuote,makeContractIntent,checkedTotalCents,
 evaluateAccess,assessChange,validateTransition,assertDay,dayAfter,fromInclusiveCoverage,
 confirmedCashCents,contractedMrrCents,acceptCommercialQuote,readCommercialAccess,
 reserveCommercialUsage,acceptanceFingerprint} from '../src/features/commercial-core/index.ts';

const ID={shop:'11111111-1111-4111-8111-111111111111',other:'11111111-1111-4111-8111-111111111112',
 actor:'11111111-1111-4111-8111-111111111113',otherActor:'11111111-1111-4111-8111-111111111114',
 offer:'22222222-2222-4222-8222-222222222222',quote:'33333333-3333-4333-8333-333333333333',
 operation:'44444444-4444-4444-8444-444444444444',contract:'55555555-5555-4555-8555-555555555555',
 otherContract:'55555555-5555-4555-8555-555555555556'};
const prod={environment:'production',accountId:'asaas-platform-1'},sandbox={environment:'sandbox',accountId:'asaas-platform-1'},
 otherAccount={environment:'production',accountId:'asaas-platform-2'};
const context={storeId:ID.shop,actorId:ID.actor,provider:prod,authorized:true};
const baseOffer={id:ID.offer,serviceCode:'domain',priceVersion:'domain-2026-v1',name:'Domínio próprio',currency:'BRL',cycle:'MONTHLY',
 unitCents:499,minQuantity:1,maxQuantity:1,sellable:true,featureEnabled:true,limits:{domains:1}};
const args={id:ID.quote,context,quantity:1,issuedOn:'2026-12-04',expiresOn:'2026-12-07'};
const acceptance={quoteId:ID.quote,operationId:ID.operation,expectedTotalCents:499,expectedPriceVersion:'domain-2026-v1',confirmed:true};
const contract={id:ID.contract,storeId:ID.shop,serviceCode:'domain',provider:prod,status:'active',financialState:'confirmed',
 cycle:'MONTHLY',contractedCents:499,priceVersion:'domain-2026-v1',providerId:'sub_valid',paidUntil:'2027-01-03',
 cancellationRequestedAt:null,renewalDisabledAt:null,cancellationEffectiveOn:null,
 administrativeSuspended:false,delinquent:false,graceThrough:'2027-01-07',renewalDueOn:'2027-01-04',limits:{domains:1}};
const period={contractId:ID.contract,storeId:ID.shop,provider:prod,chargeId:'pay_001',startOn:'2026-12-04',endExclusive:'2027-01-04',
 financialState:'confirmed',disposition:'retain',evidenceVerified:true};
const meter={storeId:ID.shop,provider:prod,resource:'domains',used:0,version:'v1'};
const req={storeId:ID.shop,provider:prod,serviceCode:'domain',today:'2026-12-04',action:'create',resource:'domains',
 requestedQuantity:1,featureEnabled:true,baseAccessAllowed:true,needsBasePlan:true,
 contracts:[contract],coverage:[period],grants:[],usage:[meter]};
const throws=(fn,msg)=>assert.throws(fn,new RegExp(msg));
const quote=()=>makeQuote(baseOffer,args);
const toQuote=(overrides={})=>({...quote(),...overrides});

// Offer, quote, price and store identity.
test('validates published offers with integer BRL cents',()=>assert.equal(validateOffer(baseOffer).unitCents,499));
test('rejects invalid service codes and decimal prices',()=>{
 throws(()=>validateOffer({...baseOffer,serviceCode:'evil/html'}),'SERVICE_CODE_INVALID');
 throws(()=>validateOffer({...baseOffer,unitCents:4.99}),'CENTS_INVALID');
});
test('rejects quote money overflow and recurring quantity >1',()=>{
 throws(()=>checkedTotalCents(2147483647,2),'CENTS_INVALID');
 throws(()=>validateOffer({...baseOffer,maxQuantity:2}),'RECURRING_QUANTITY_INVALID');
});
test('quote snapshot is immutable at creation and fully checked at read',()=>{
 const q=quote();assert(Object.isFrozen(q));assert(Object.isFrozen(q.limits));assert.equal(validateQuote(q).totalCents,499);
});
test('quote rejects actor, offer ID and provider shape tampering',()=>{
 throws(()=>validateQuote(toQuote({actorId:'fake'})),'IDENTITY_INVALID');
 throws(()=>validateQuote(toQuote({offerId:'fake'})),'IDENTITY_INVALID');
 throws(()=>validateQuote(toQuote({provider:{environment:'production',accountId:''}})),'PROVIDER_SCOPE_INVALID');
});
test('quote rejects cycle, currency, quantity, total and bad limits',()=>{
 throws(()=>validateQuote(toQuote({cycle:'WEEKLY'})),'QUOTE_INVALID');
 throws(()=>validateQuote(toQuote({currency:'USD'})),'QUOTE_INVALID');
 throws(()=>validateQuote(toQuote({quantity:2})),'QUOTE_MISMATCH');
 throws(()=>validateQuote(toQuote({totalCents:99})),'QUOTE_MISMATCH');
 throws(()=>validateQuote(toQuote({limits:{domains:-1}})),'LIMITS_INVALID');
});
test('quote rejected when tenant, actor, environment or provider account differ',()=>{
 const q=quote();
 for(const ctx of [{...context,storeId:ID.other},{...context,actorId:ID.otherActor},
   {...context,provider:sandbox},{...context,provider:otherAccount}]){
  throws(()=>acceptQuote(q,baseOffer,acceptance,ctx,'2026-12-05'),'QUOTE_MISMATCH');
 }
});
test('quote rejects altered amount, mutated version and expiration',()=>{
 throws(()=>acceptQuote(quote(),baseOffer,{...acceptance,expectedTotalCents:1},context,'2026-12-05'),'QUOTE_MISMATCH');
 throws(()=>acceptQuote(quote(),{...baseOffer,priceVersion:'domain-v2'},acceptance,context,'2026-12-05'),'PRICE_STALE');
 throws(()=>acceptQuote(quote(),baseOffer,acceptance,context,'2026-12-08'),'QUOTE_EXPIRED');
});
test('quote detects immutable snapshot tampering and unpublished offer',()=>{
 throws(()=>acceptQuote(toQuote({unitCents:500,totalCents:500}),baseOffer,{...acceptance,expectedTotalCents:500},context,'2026-12-05'),'QUOTE_TAMPERED');
 throws(()=>acceptQuote(toQuote({limits:{domains:100}}),baseOffer,acceptance,context,'2026-12-05'),'QUOTE_TAMPERED');
 throws(()=>makeQuote({...baseOffer,sellable:false},args),'NOT_FOR_SALE');
});
test('cannot accept without trusted authorization context',()=>throws(()=>makeQuote(baseOffer,{...args,context:{...context,authorized:false}}),'AUTHORIZATION_REQUIRED'));

test('recurring addon and base plan have separate subscription operation',()=>{
 const intent=makeContractIntent(quote(),ID.operation,[],'2026-12-04');
 assert.equal(intent.separateSubscription,true);assert.equal(intent.kind,'recurring');assert.equal(intent.amountCents,499);
 assert.match(intent.externalReference,/commercial/);
});
test('same environment existing active/pending prevents duplicate; sandbox does not',()=>{
 throws(()=>makeContractIntent(quote(),ID.operation,[contract],'2026-12-04'),'CONTRACT_EXISTS_RECONCILE');
 throws(()=>makeContractIntent(quote(),ID.operation,[{...contract,status:'pending'}],'2026-12-04'),'CONTRACT_EXISTS_RECONCILE');
 assert.equal(makeContractIntent(quote(),ID.operation,[{...contract,provider:sandbox}],'2026-12-04').kind,'recurring');
});
test('historical canceled contract does not block a new one in same environment',()=>{
 assert.equal(makeContractIntent(quote(),ID.operation,[{...contract,status:'canceled',paidUntil:'2026-11-30',cancellationEffectiveOn:'2026-11-30'}],'2026-12-04').kind,'recurring');
});
test('canceled but still paid contract blocks premature duplicate purchase',()=>{
 throws(()=>makeContractIntent(quote(),ID.operation,[{...contract,status:'canceled',cancellationEffectiveOn:'2026-11-30'}],'2026-12-04'),'CONTRACT_EXISTS_RECONCILE');
});
test('one time service has no subscription',()=>{
 const one={...baseOffer,serviceCode:'ai.topup',cycle:'ONE_TIME',unitCents:100,maxQuantity:10};
 const q=makeQuote(one,{...args,quantity:3});const intent=makeContractIntent(q,ID.operation,[],'2026-12-04');
 assert.equal(intent.amountCents,300);assert.equal(intent.separateSubscription,false);
});

// Coverage and chronological edge cases.
test('converts inclusive legacy paid_until into exclusive boundary',()=>{
 assert.deepEqual(fromInclusiveCoverage('2026-12-04','2027-01-03'),{startOn:'2026-12-04',endExclusive:'2027-01-04'});
});
test('calendar boundary February non leap and leap years',()=>{
 assert.equal(dayAfter('2027-02-28'),'2027-03-01');assert.equal(dayAfter('2028-02-28'),'2028-02-29');
 assert.equal(dayAfter('2028-02-29'),'2028-03-01');
});
test('calendar boundary 30, 31 and year-end',()=>{
 assert.equal(dayAfter('2026-04-30'),'2026-05-01');assert.equal(dayAfter('2026-01-31'),'2026-02-01');
 assert.equal(dayAfter('2026-12-31'),'2027-01-01');
});
test('invalid date or reversed period rejects',()=>{
 throws(()=>assertDay('2026-02-30'),'DAY_INVALID');
 throws(()=>fromInclusiveCoverage('2027-01-01','2026-12-31'),'COVERAGE_INVALID');
});
test('confirmed period allows access inside [start,end)',()=>{
 assert.equal(evaluateAccess(req).allowed,true);
 assert.equal(evaluateAccess({...req,today:'2027-01-04'}).allowed,false);
});
test('future early-renewal invoice never authorizes old gap',()=>{
 const future={...period,chargeId:'pay_next',startOn:'2027-02-01',endExclusive:'2027-03-01'};
 const d=evaluateAccess({...req,coverage:[{...period,endExclusive:'2026-12-05'},future],
   today:'2027-01-06',contracts:[{...contract,paidUntil:'2027-02-28'}]});
 assert.equal(d.allowed,false);
});
test('late payment covers only its explicitly assigned period',()=>{
 const late={...period,startOn:'2026-12-10',endExclusive:'2027-01-10'};
 assert.equal(evaluateAccess({...req,coverage:[late],today:'2026-12-09'}).allowed,false);
 assert.equal(evaluateAccess({...req,coverage:[late],today:'2026-12-10'}).allowed,true);
});
test('fully refunded, disputed, chargeback and revoked periods deny access',()=>{
 for(const financialState of ['refunded','disputed','chargeback','reversed']){
  assert.equal(evaluateAccess({...req,coverage:[{...period,financialState,disposition:'revoke'}]}).allowed,false);
 }
});
test('partial refund retains access only with explicit retained coverage decision',()=>{
 assert.equal(evaluateAccess({...req,coverage:[{...period,financialState:'partially_refunded',disposition:'retain'}]}).allowed,true);
 assert.equal(evaluateAccess({...req,coverage:[{...period,financialState:'partially_refunded',disposition:'review'}]}).allowed,false);
});
test('reversal of same charge invalidates earlier settlement',()=>{
 assert.equal(evaluateAccess({...req,coverage:[period,{...period,financialState:'reversed',disposition:'revoke'}]}).allowed,false);
});
test('unverified settlement is never entitlement',()=>{
 assert.equal(evaluateAccess({...req,coverage:[{...period,evidenceVerified:false}]}).allowed,false);
});
test('grace only explicit, immediately after settled period and no disabled renewal',()=>{
 const c={...contract,status:'late',delinquent:true};
 assert.equal(evaluateAccess({...req,contracts:[c],today:'2027-01-05'}).reason,'grace');
 assert.equal(evaluateAccess({...req,contracts:[c],today:'2027-01-08'}).allowed,false);
 assert.equal(evaluateAccess({...req,contracts:[{...c,renewalDisabledAt:'2027-01-01'}],today:'2027-01-05'}).allowed,false);
 assert.equal(evaluateAccess({...req,contracts:[{...c,renewalDueOn:'2027-01-08'}],today:'2027-01-05'}).allowed,false);
});
test('legacy paid_until fallback only with explicit verified compatibility',()=>{
 assert.equal(evaluateAccess({...req,coverage:[],verifiedLegacyContracts:[]}).allowed,false);
 assert.equal(evaluateAccess({...req,coverage:[],verifiedLegacyContracts:[ID.contract]}).allowed,true);
});
test('historical canceled and new active contracts coexist without false duplicate',()=>{
 const historical={...contract,status:'canceled',paidUntil:'2026-11-30',cancellationEffectiveOn:'2026-12-01'};
 const current={...contract,id:ID.otherContract};
 assert.equal(evaluateAccess({...req,contracts:[historical,current],
 coverage:[{...period,contractId:ID.otherContract}]}).allowed,true);
});
test('cancellation of renewal preserves paid period but admin suspension revokes',()=>{
 assert.equal(evaluateAccess({...req,contracts:[{...contract,status:'canceled',renewalDisabledAt:'2026-12-06'}]}).allowed,true);
 assert.equal(evaluateAccess({...req,contracts:[{...contract,administrativeSuspended:true}]}).allowed,false);
});
test('sandbox and other provider-account contract or coverage cannot authorize production',()=>{
 assert.equal(evaluateAccess({...req,contracts:[{...contract,provider:sandbox}],coverage:[{...period,provider:sandbox}]}).allowed,false);
 assert.equal(evaluateAccess({...req,contracts:[{...contract,provider:otherAccount}],coverage:[{...period,provider:otherAccount}]}).allowed,false);
 assert.equal(evaluateAccess({...req,coverage:[{...period,provider:sandbox}]}).allowed,false);
});
test('financially confirmed coverage in mismatched account does not grant access',()=>{
 assert.equal(evaluateAccess({...req,contracts:[{...contract,provider:otherAccount}],coverage:[period]}).allowed,false);
});

// Quotas, meters and operation semantics.
test('missing quota does not mean unlimited',()=>{
 const d=evaluateAccess({...req,contracts:[{...contract,limits:{}}]});
 assert.equal(d.allowed,false);assert.equal(d.reason,'quota_missing');
});
test('explicit unlimited quota still requires a valid usage meter',()=>{
 const unlimited={...contract,limits:{domains:'unlimited'}};
 assert.equal(evaluateAccess({...req,contracts:[unlimited]}).remaining,'unlimited');
 assert.equal(evaluateAccess({...req,contracts:[unlimited],usage:[]}).reason,'meter_missing');
});
test('missing or duplicate usage meter rejects writes',()=>{
 assert.equal(evaluateAccess({...req,usage:[]}).reason,'meter_missing');
 throws(()=>evaluateAccess({...req,usage:[meter,meter]}),'DUPLICATE_METER');
});
test('read and delete allowed at cap; create blocked',()=>{
 const full={...meter,used:1};
 assert.equal(evaluateAccess({...req,usage:[full]}).reason,'limit_reached');
 assert.equal(evaluateAccess({...req,usage:[full],action:'read',requestedQuantity:0}).allowed,true);
 assert.equal(evaluateAccess({...req,usage:[full],action:'delete',requestedQuantity:0}).allowed,true);
});
test('requested quantity cannot overflow remaining quota',()=>{
 assert.equal(evaluateAccess({...req,requestedQuantity:2}).reason,'limit_reached');
 throws(()=>evaluateAccess({...req,requestedQuantity:0}),'REQUEST_QUANTITY_INVALID');
});
test('usage from a sandbox meter cannot satisfy production quota',()=>{
 assert.equal(evaluateAccess({...req,usage:[{...meter,provider:sandbox}]}).reason,'meter_missing');
});
test('trial/courtesy cannot count as paid coverage',()=>{
 const grant={id:'grant-1',storeId:ID.shop,serviceCode:'domain',provider:prod,kind:'trial',startsOn:'2026-12-01',endExclusive:'2027-01-01',
   revoked:false,audited:true,limits:{domains:1}};
 const d=evaluateAccess({...req,contracts:[],coverage:[],grants:[grant]});
 assert.equal(d.source,'trial');assert.equal(d.allowed,true);
 assert.equal(evaluateAccess({...req,contracts:[],coverage:[],grants:[{...grant,provider:sandbox}]}).allowed,false);
});
test('unapproved/revoked grants and base/sale gates deny',()=>{
 const grant={id:'g',storeId:ID.shop,serviceCode:'domain',provider:prod,kind:'courtesy',startsOn:'2026-12-01',endExclusive:null,
   revoked:false,audited:false,limits:{domains:1}};
 assert.equal(evaluateAccess({...req,contracts:[],coverage:[],grants:[grant]}).allowed,false);
 assert.equal(evaluateAccess({...req,baseAccessAllowed:false}).reason,'base_required');
 assert.equal(evaluateAccess({...req,featureEnabled:false}).reason,'feature_off');
});
test('reconciliation and pending payment never grant access',()=>{
 const base={...req,contracts:[],coverage:[]};
 assert.equal(evaluateAccess({...base,pending:'reconciling'}).reason,'in_reconciliation');
 assert.equal(evaluateAccess({...base,pending:'payment_pending'}).reason,'pending_payment');
});

// Commercial changes and financial accounting separation.
test('upgrade and downgrade both scheduled next cycle; no proration',()=>{
 assert.equal(assessChange(contract,{serviceCode:'domain',contractedCents:599,limits:{domains:2}},{domains:1}).timing,'next_cycle');
 assert.equal(assessChange(contract,{serviceCode:'domain',contractedCents:399,limits:{domains:1}},{domains:1}).timing,'next_cycle');
});
test('downgrade below consumption blocked and missing meter fails',()=>{
 const c={...contract,limits:{domains:2}};
 assert.equal(assessChange(c,{serviceCode:'domain',contractedCents:399,limits:{domains:1}},{domains:2}).timing,'blocked');
 throws(()=>assessChange(c,{serviceCode:'domain',contractedCents:399,limits:{domains:1}},{}),'USAGE_UNAVAILABLE');
});
test('contract transition does not infer payment from access',()=>{
 throws(()=>validateTransition('pending','active',{kind:'none'}),'PAYMENT_PROOF_REQUIRED');
 throws(()=>validateTransition('active','canceled',{kind:'none'}),'CANCEL_PROOF_REQUIRED');
 throws(()=>validateTransition('suspended','active',{kind:'provider_verified'}),'FINANCIAL_EVIDENCE_REQUIRED');
 assert.doesNotThrow(()=>validateTransition('active','canceled',{kind:'cancel_confirmed'}));
});
test('cash receipt from verified evidence only, not from access',()=>{
 const evidence={evidenceId:'e-1',provider:prod,providerPaymentId:'pay_1',contractId:ID.contract,operationId:ID.operation,
   externalReference:'ref-1',currency:'BRL',grossCents:499,refundedCents:100,state:'partially_refunded',
   verifiedAt:'2026-12-04T12:00:00Z',verifiedBy:'asaas_adapter'};
 assert.equal(confirmedCashCents(evidence),399);
 assert.equal(confirmedCashCents({...evidence,state:'disputed'}),0);
 throws(()=>confirmedCashCents({...evidence,refundedCents:500}),'REFUND_OVERFLOW');
});
test('MRR is contracted not cash, excludes disabled renewal',()=>{
 assert.equal(contractedMrrCents([contract,{...contract,id:ID.otherContract,renewalDisabledAt:'2026-12-04'}]),499);
 assert.equal(contractedMrrCents([{...contract,cycle:'ONE_TIME'}]),0);
});

// Adapter-based use cases. Repositories here simulate the intended atomic DB behavior.
function harness({offer=baseOffer,stored=quote(),contracts=[],coverage=[],grants=[],usage=[meter]}={}){
 const accepted=new Map(),prepared=new Map(),snapshot={offer};
 const key=(ctx,id)=>[ctx.provider.environment,ctx.provider.accountId,ctx.storeId,id].join('/');
 const read={
   async loadQuoteById(ctx,id){return ctx.storeId===stored.storeId&&ctx.actorId===stored.actorId&&id===stored.id?{quote:stored,integrityVerified:true}:null;},
   async loadOfferById(id){return id===snapshot.offer.id?snapshot.offer:null;},
   async loadContracts(storeId,provider){return contracts.filter(x=>x.storeId===storeId&&x.provider.environment===provider.environment&&x.provider.accountId===provider.accountId);},
   async loadCoverage(storeId,provider){return coverage.filter(x=>x.storeId===storeId&&x.provider.environment===provider.environment&&x.provider.accountId===provider.accountId);},
   async loadGrants(storeId,provider){return grants.filter(x=>x.storeId===storeId&&x.provider.environment===provider.environment&&x.provider.accountId===provider.accountId);},
   async loadUsage(storeId,provider){return usage.filter(x=>x.storeId===storeId&&x.provider.environment===provider.environment&&x.provider.accountId===provider.accountId);}
 };
 const write={
   async findAcceptedByIdempotency(ctx,id){return accepted.get(key(ctx,id))??null;},
   async acceptQuoteAtomic(ctx,input,at){
     const fingerprint=acceptanceFingerprint(ctx,input),k=key(ctx,input.quoteId);
     const prior=accepted.get(k);
     if(prior){if(prior.requestFingerprint!==fingerprint)throw Error('IDEMPOTENCY_CONFLICT');return {...prior,reused:true};}
     const current=await read.loadQuoteById(ctx,input.quoteId);
     if(!current||current.integrityVerified!==true)throw Error('QUOTE_NOT_FOUND_OR_UNVERIFIED');
     const chosen=acceptQuote(current.quote,snapshot.offer,input,ctx,at.slice(0,10));
     const intent=makeContractIntent(chosen,input.operationId,contracts,at.slice(0,10));
     const rec={operationId:intent.operationId,idempotencyKey:intent.idempotencyKey,storeId:ctx.storeId,actorId:ctx.actorId,
       provider:ctx.provider,requestFingerprint:fingerprint,intent,state:'reserved'};
     accepted.set(k,rec);return rec;
   }
 };
 const finance={async prepareIntent(intent){if(!prepared.has(intent.operationId))prepared.set(intent.operationId,intent);
   else assert.deepEqual(prepared.get(intent.operationId),intent);return {operationId:intent.operationId,state:'pending'};},
   async getVerifiedEvidence(){return [];}};
 return {read,write,finance,accepted,prepared,snapshot};
}
test('server use case accepts quote from trusted repository through mocked finance port',async()=>{
 const h=harness();const res=await acceptCommercialQuote(context,acceptance,'2026-12-04',h);
 assert.equal(res.reused,false);assert.equal(res.state,'pending');assert.equal(h.prepared.size,1);
});
test('idempotent retry returns same operation after price catalog changes',async()=>{
 const h=harness();const first=await acceptCommercialQuote(context,acceptance,'2026-12-04',h);
 h.snapshot.offer={...baseOffer,priceVersion:'domain-2027-v2',unitCents:700};
 const second=await acceptCommercialQuote(context,acceptance,'2026-12-09',h);
 assert.deepEqual(second.intent,first.intent);assert.equal(second.reused,true);assert.equal(h.prepared.size,1);
});
test('same key with different quote amount yields conflict',async()=>{
 const h=harness();await acceptCommercialQuote(context,acceptance,'2026-12-04',h);
 await assert.rejects(acceptCommercialQuote(context,{...acceptance,expectedTotalCents:500},'2026-12-04',h),/IDEMPOTENCY_CONFLICT/);
});
test('parallel repeated accepts remain one persistent operation',async()=>{
 const h=harness();const responses=await Promise.all(Array.from({length:20},()=>acceptCommercialQuote(context,acceptance,'2026-12-04',h)));
 assert.equal(new Set(responses.map(x=>x.operationId)).size,1);assert.equal(h.accepted.size,1);assert.equal(h.prepared.size,1);
});
test('unverified quote repository result cannot start financial intent',async()=>{
 const h=harness();h.read.loadQuoteById=async()=>({quote:quote(),integrityVerified:false});
 await assert.rejects(acceptCommercialQuote(context,acceptance,'2026-12-04',h),/QUOTE_NOT_FOUND_OR_UNVERIFIED/);
 assert.equal(h.prepared.size,0);
});
test('readCommercialAccess loads trusted tenant data through adapters',async()=>{
 const h=harness({contracts:[contract],coverage:[period]});
 const d=await readCommercialAccess(context,'domain','create',{
   today:'2026-12-04',featureEnabled:true,baseAccessAllowed:true,needsBasePlan:true,resource:'domains',requestedQuantity:1},h.read);
 assert.equal(d.allowed,true);
});
test('atomic mock reservation cannot double-spend final quota in parallel',async()=>{
 const decision=evaluateAccess(req);let used=0;const table=new Map();
 const atomicPort={async reserveAtomic(x){
  const old=table.get(x.operationId);if(old)return {...old,reused:true};
  if(used+x.requestedQuantity>x.limit)throw Error('ATOMIC_CAPACITY_EXCEEDED');
  used+=x.requestedQuantity;const data={reservationId:x.operationId,usedAfter:used,reused:false};table.set(x.operationId,data);return data;
 },async commitAtomic(){},async releaseAtomic(){}};
 const ids=[ID.operation,'44444444-4444-4444-8444-444444444445'];
 const outcome=await Promise.allSettled(ids.map(operationId=>reserveCommercialUsage(context,decision,
   {operationId,resource:'domains',requestedQuantity:1},atomicPort)));
 assert.equal(outcome.filter(x=>x.status==='fulfilled').length,1);
 assert.equal(outcome.filter(x=>x.status==='rejected').length,1);assert.equal(used,1);
});
test('reserveCommercialUsage rejects readonly and wrong quantities',async()=>{
 const mock={async reserveAtomic(){throw Error('SHOULD_NOT_RUN');},async commitAtomic(){},async releaseAtomic(){}};
 await assert.rejects(reserveCommercialUsage(context,evaluateAccess({...req,action:'read',requestedQuantity:0}),
   {operationId:ID.operation,resource:'domains',requestedQuantity:1},mock),/USAGE_DECISION_SCOPE_MISMATCH/);
});

// Future services remain fixtures ONLY (no sale flags or real integrations).
const codes=['marketplace.tiktok_shop','marketplace.mercado_livre','marketplace.shopee','messaging.whatsapp_business',
 'erp.bling','marketing.google_shopping','domain','storage.extra','ai.bulk','messaging.credits','media.video','service.one_time'];
for(const [i,serviceCode] of codes.entries()){
 test(`universal fixture: ${serviceCode} uses same quote, contract intent and access interface`,()=>{
  const oneTime=serviceCode==='messaging.credits'||serviceCode==='service.one_time';
  const fixture={...baseOffer,id:`${String(i+1).padStart(8,'0')}-2222-4222-8222-222222222222`,serviceCode,
    cycle:oneTime?'ONE_TIME':'MONTHLY',minQuantity:1,maxQuantity:oneTime?5:1,unitCents:200+i,
    sellable:true,featureEnabled:true,limits:{units:3}};
  const q=makeQuote(fixture,{...args,quantity:1});
  const accepted=acceptQuote(q,fixture,{...acceptance,expectedTotalCents:q.totalCents,expectedPriceVersion:q.priceVersion},context,'2026-12-05');
  const intent=makeContractIntent(accepted,ID.operation,[],'2026-12-04');
  assert.equal(intent.kind,oneTime?'one_time':'recurring');
  const resourceContract={...contract,serviceCode,limits:{units:3}};
  const decision=evaluateAccess({...req,serviceCode,resource:'units',contracts:[resourceContract],usage:[{...meter,resource:'units'}]});
  assert.equal(decision.allowed,true);
 });
}

test('pending contract never grants access even with stale settled coverage',()=>{
 assert.equal(evaluateAccess({...req,contracts:[{...contract,status:'pending'}]}).allowed,false);
});
test('disputed contract cannot rely on outdated confirmed coverage row',()=>{
 assert.equal(evaluateAccess({...req,contracts:[{...contract,financialState:'disputed'}]}).allowed,false);
});
test('overlapping current paid contracts are reconciliation error, not arbitrary selection',()=>{
 throws(()=>evaluateAccess({...req,contracts:[contract,{...contract,id:ID.otherContract}],
  coverage:[period,{...period,contractId:ID.otherContract,chargeId:'pay_002'}]}),'OVERLAPPING_CONTRACTS_RECONCILE');
});
test('admin suspension denies even if a separate courtesy grant exists',()=>{
 const grant={id:'grant',storeId:ID.shop,serviceCode:'domain',provider:prod,kind:'courtesy',startsOn:'2026-12-01',endExclusive:null,
  audited:true,revoked:false,limits:{domains:10}};
 assert.equal(evaluateAccess({...req,contracts:[{...contract,administrativeSuspended:true}],grants:[grant]}).allowed,false);
});
test('verified trial entitlement can reserve quota with grant identity',async()=>{
 const grant={id:'grant',storeId:ID.shop,serviceCode:'domain',provider:prod,kind:'trial',startsOn:'2026-12-01',endExclusive:'2027-01-01',
  audited:true,revoked:false,limits:{domains:1}};
 const decision=evaluateAccess({...req,contracts:[],coverage:[],grants:[grant]});
 let got;
 const port={async reserveAtomic(x){got=x;return {reservationId:'reservation',usedAfter:1,reused:false}},
  async commitAtomic(){},async releaseAtomic(){}};
 await reserveCommercialUsage(context,decision,{operationId:ID.operation,resource:'domains',requestedQuantity:1},port);
 assert.equal(got.grantId,'grant');assert.equal(got.contractId,null);
});
test('acceptanceFingerprint is tenant-, actor- and provider-account-scoped',()=>{
 const a=acceptanceFingerprint(context,acceptance);
 assert.notEqual(a,acceptanceFingerprint({...context,provider:sandbox},acceptance));
 assert.notEqual(a,acceptanceFingerprint({...context,provider:otherAccount},acceptance));
 assert.notEqual(a,acceptanceFingerprint({...context,actorId:ID.otherActor},acceptance));
});

test('raw quote object from browser cannot be passed directly to intent creation',()=>{
 const fromBrowser=JSON.parse(JSON.stringify(quote()));
 throws(()=>makeContractIntent(fromBrowser,ID.operation,[],'2026-12-04'),'QUOTE_NOT_TRUSTED');
});
test('reservation cannot cross resource, store or provider context with reused access decision',async()=>{
 const decision=evaluateAccess(req);
 const port={async reserveAtomic(){throw Error('SHOULD_NOT_RUN')},async commitAtomic(){},async releaseAtomic(){}};
 await assert.rejects(reserveCommercialUsage(context,decision,{operationId:ID.operation,resource:'credits',requestedQuantity:1},port),/USAGE_DECISION_SCOPE_MISMATCH/);
 await assert.rejects(reserveCommercialUsage({...context,provider:sandbox},decision,
  {operationId:ID.operation,resource:'domains',requestedQuantity:1},port),/USAGE_DECISION_SCOPE_MISMATCH/);
 await assert.rejects(reserveCommercialUsage({...context,storeId:ID.other},decision,
  {operationId:ID.operation,resource:'domains',requestedQuantity:1},port),/USAGE_DECISION_SCOPE_MISMATCH/);
});
test('an unrelated, canceled and expired admin suspension does not block new valid contract',()=>{
 const historical={...contract,status:'canceled',paidUntil:'2026-11-30',administrativeSuspended:true};
 const current={...contract,id:ID.otherContract};
 const d=evaluateAccess({...req,contracts:[historical,current],coverage:[{...period,contractId:ID.otherContract}]});
 assert.equal(d.allowed,true);
});
