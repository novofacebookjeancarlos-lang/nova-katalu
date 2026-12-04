import test from 'node:test';
import assert from 'node:assert/strict';
import {validateOffer,makeQuote,acceptQuote,makeContractIntent,checkedTotalCents,
 evaluateAccess,assessChange,validateTransition,isRecognizedRevenue,assertDay} from '../src/features/commercial-core/index.ts';
const shop='11111111-1111-4111-8111-111111111111',qid='22222222-2222-4222-8222-222222222222',op='33333333-3333-4333-8333-333333333333';
const offer={serviceCode:'domain',priceVersion:'domain-2026-v1',name:'Domínio próprio',currency:'BRL',cycle:'MONTHLY',unitCents:499,
 minQuantity:1,maxQuantity:1,sellable:true,featureEnabled:true,limits:{domains:1}};
const issued={id:qid,storeId:shop,quantity:1,issuedOn:'2026-12-04',expiresOn:'2026-12-07'};
const acceptance={quoteId:qid,storeId:shop,expectedTotalCents:499,expectedPriceVersion:'domain-2026-v1',confirmed:true};
const contract={id:'44444444-4444-4444-8444-444444444444',storeId:shop,serviceCode:'domain',status:'active',cycle:'MONTHLY',contractedCents:499,
 priceVersion:'domain-2026-v1',providerEnvironment:'production',providerId:'sub_valid',paidUntil:'2027-01-03',renewalDueOn:'2027-01-04',
 cancelAtPeriodEnd:false,graceThrough:'2027-01-07',limits:{domains:1}};
const coverage={contractId:contract.id,startOn:'2026-12-04',endOn:'2027-01-03',chargeId:'pay_123',state:'settled'};
const req={storeId:shop,serviceCode:'domain',today:'2026-12-04',featureEnabled:true,baseAccessAllowed:true,needsBasePlan:true,
 contracts:[contract],coverage:[coverage],grants:[],usage:[],resource:'domains'};
const reject=(fn,match)=>assert.throws(fn,match);
test('offer valid and versioned',()=>assert.equal(validateOffer(offer).unitCents,499));
test('reject invalid code and unknown money representation',()=>{
 reject(()=>validateOffer({...offer,serviceCode:'bad/route'}),/SERVICE_CODE_INVALID/);
 reject(()=>validateOffer({...offer,unitCents:4.99}),/CENTS_INVALID/);
});
test('reject integer overflow and billing quantity >1',()=>{
 reject(()=>checkedTotalCents(2147483647,2),/CENTS_INVALID/);
 reject(()=>validateOffer({...offer,maxQuantity:2}),/RECURRING_QUANTITY_INVALID/);
});
test('quote is immutable and priced by server',()=>{
 const quote=makeQuote(offer,issued); assert.equal(quote.totalCents,499);
 assert.ok(Object.isFrozen(quote));assert.ok(Object.isFrozen(quote.limits));
});
test('quote tampering and tenant hijack rejected',()=>{
 const q=makeQuote(offer,issued);
 reject(()=>acceptQuote(q,offer,{...acceptance,expectedTotalCents:1},'2026-12-05'),/QUOTE_MISMATCH/);
 reject(()=>acceptQuote(q,offer,{...acceptance,storeId:'9'},'2026-12-05'),/QUOTE_MISMATCH/);
});
test('quote stale revision and expiration rejected',()=>{
 const q=makeQuote(offer,issued);
 reject(()=>acceptQuote(q,{...offer,priceVersion:'domain-2027-v2'},acceptance,'2026-12-05'),/PRICE_STALE/);
 reject(()=>acceptQuote(q,offer,acceptance,'2026-12-08'),/QUOTE_EXPIRED/);
});
test('disabled sale cannot create quote or accept',()=>{
 reject(()=>makeQuote({...offer,sellable:false},issued),/NOT_FOR_SALE/);
 reject(()=>acceptQuote(makeQuote(offer,issued),{...offer,featureEnabled:false},acceptance,'2026-12-04'),/OFFER_UNAVAILABLE/);
});
test('recurring independent subscription, addon can have its own due date',()=>{
 const q=makeQuote(offer,issued);const intent=makeContractIntent(q,op,[]);
 assert.equal(intent.separateSubscription,true);assert.equal(intent.amountCents,499);
 assert.equal(intent.kind,'recurring');
});
test('duplicate recurring contract blocks new provider intent',()=>{
 reject(()=>makeContractIntent(makeQuote(offer,issued),op,[contract]),/CONTRACT_EXISTS_RECONCILE/);
 reject(()=>makeContractIntent(makeQuote(offer,issued),op,[{...contract,status:'pending'}]),/CONTRACT_EXISTS_RECONCILE/);
});
test('one-time topup never creates recurring subscription',()=>{
 const q=makeQuote({...offer,serviceCode:'ai.topup',cycle:'ONE_TIME',minQuantity:1,maxQuantity:10,unitCents:100},
 {...issued,quantity:3});
 const intent=makeContractIntent(q,op,[]);assert.equal(intent.kind,'one_time');assert.equal(intent.separateSubscription,false);assert.equal(intent.amountCents,300);
});
test('access paid only after settled coverage',()=>{
 assert.equal(evaluateAccess(req).allowed,true);
 assert.equal(evaluateAccess({...req,coverage:[],legacyPaidUntilVerified:false}).allowed,false);
 assert.equal(evaluateAccess({...req,contracts:[{...contract,status:'pending'}]}).allowed,false);
});
test('future payment never bridges previous gap',()=>{
 const periods=[{...coverage,startOn:'2026-10-01',endOn:'2026-10-31'},
 {...coverage,chargeId:'pay_future',startOn:'2027-02-01',endOn:'2027-02-28'}];
 const decision=evaluateAccess({...req,coverage:periods,today:'2027-01-06',contracts:[{...contract,status:'active',paidUntil:'2027-02-28'}]});
 assert.equal(decision.allowed,false);
});
test('reversal invalidates coverage even if settled duplicate exists',()=>{
 const d=evaluateAccess({...req,coverage:[coverage,{...coverage,state:'reversed'}]});
 assert.equal(d.allowed,false);
});
test('grace only follows last settled period and verified due date',()=>{
 const grace=evaluateAccess({...req,today:'2027-01-06',contracts:[{...contract,status:'late'}]});
 assert.equal(grace.allowed,true);assert.equal(grace.reason,'grace');
 assert.equal(evaluateAccess({...req,today:'2027-01-08',contracts:[{...contract,status:'late'}]}).allowed,false);
 assert.equal(evaluateAccess({...req,today:'2027-01-06',contracts:[{...contract,status:'late',renewalDueOn:'2027-01-10'}]}).allowed,false);
});
test('legacy coverage requires explicit SQL verified switch',()=>{
 const legacy={...req,coverage:[],legacyPaidUntilVerified:true};
 assert.equal(evaluateAccess(legacy).allowed,true);
 assert.equal(evaluateAccess({...legacy,legacyPaidUntilVerified:false}).allowed,false);
});
test('limit blocks new usage; unlimited resource returns null',()=>{
 assert.equal(evaluateAccess({...req,usage:[{resource:'domains',used:1}]}).reason,'limit_reached');
 assert.equal(evaluateAccess({...req,resource:undefined}).limit,null);
});
test('paid period survives scheduled cancellation; suspension denies',()=>{
 assert.equal(evaluateAccess({...req,contracts:[{...contract,cancelAtPeriodEnd:true}]}).allowed,true);
 assert.equal(evaluateAccess({...req,contracts:[{...contract,status:'suspended'}]}).allowed,false);
});
test('courtesy and trial cannot count as monetary revenue',()=>{
 const grant={id:'g',storeId:shop,serviceCode:'domain',kind:'courtesy',startsOn:'2026-12-01',endsOn:'2026-12-31',
 revoked:false,audited:true,limits:{domains:2}};
 const d=evaluateAccess({...req,contracts:[],coverage:[],grants:[grant]});
 assert.equal(d.source,'courtesy');assert.equal(d.allowed,true);
 assert.equal(isRecognizedRevenue(d.source),false);
 assert.equal(isRecognizedRevenue('paid'),true);
});
test('unverified and revoked grants ignored',()=>{
 const g={id:'g',storeId:shop,serviceCode:'domain',kind:'trial',startsOn:'2026-12-01',endsOn:'2026-12-31',
 revoked:false,audited:false,limits:{domains:1}};
 assert.equal(evaluateAccess({...req,contracts:[],coverage:[],grants:[g]}).allowed,false);
 assert.equal(evaluateAccess({...req,contracts:[],coverage:[],grants:[{...g,audited:true,revoked:true}]}).allowed,false);
});
test('base entitlement and feature gates always enforced',()=>{
 assert.equal(evaluateAccess({...req,baseAccessAllowed:false}).reason,'base_required');
 assert.equal(evaluateAccess({...req,featureEnabled:false}).reason,'feature_off');
});
test('pending reconciliation is not entitlement',()=>{
 assert.equal(evaluateAccess({...req,contracts:[],coverage:[],pending:'reconciling'}).reason,'in_reconciliation');
 assert.equal(evaluateAccess({...req,contracts:[],coverage:[],pending:'payment_pending'}).reason,'pending_payment');
});
test('upgrade after payment and downgrade next cycle',()=>{
 assert.equal(assessChange(contract,{serviceCode:'domain',contractedCents:599,limits:{domains:2}},{domains:1}).timing,'after_payment');
 assert.equal(assessChange(contract,{serviceCode:'domain',contractedCents:399,limits:{domains:1}},{domains:1}).timing,'next_cycle');
});
test('downgrade below usage blocked',()=>{
 const d=assessChange({...contract,limits:{domains:2}},{serviceCode:'domain',contractedCents:399,limits:{domains:1}},{domains:2});
 assert.equal(d.timing,'blocked'); assert.equal(d.reductions.length,1);
});
test('contract transitions need provider proof',()=>{
 reject(()=>validateTransition('pending','active','none'),/PAYMENT_PROOF_REQUIRED/);
 reject(()=>validateTransition('active','canceled','none'),/CANCEL_PROOF_REQUIRED/);
 assert.doesNotThrow(()=>validateTransition('late','active','provider_reconciled'));
 reject(()=>validateTransition('canceled','active','provider_settled'),/CONTRACT_TRANSITION_INVALID/);
});
test('invalid business date fails closed',()=>reject(()=>assertDay('2026-02-30'),/DAY_INVALID/));
