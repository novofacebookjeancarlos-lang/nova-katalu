import test from 'node:test';
import assert from 'node:assert/strict';
import {activeVerifiedPeriods,effectiveFinancialObservations,dayAfter,makeQuote,acceptQuote,
 makeContractIntent,compareCommercialAuthority,evaluateAccess,CommercialPostgresWriteAdapter,
 CommercialPostgresReadAdapter,CommercialPostgresUsageAdapter} from '../src/features/commercial-core/index.ts';
const store='11111111-1111-4111-8111-111111111111',actor='22222222-2222-4222-8222-222222222222';
const offerId='33333333-3333-4333-8333-333333333333',quoteId='44444444-4444-4444-8444-444444444444';
const operation='55555555-5555-4555-8555-555555555555',contractId='66666666-6666-4666-8666-666666666666';
const provider={environment:'production',accountId:'88888888-8888-4888-8888-888888888888'},sandbox={...provider,environment:'sandbox'};
const context={storeId:store,actorId:actor,provider,authorized:true};
const offer={id:offerId,serviceCode:'marketplace.tiktok',name:'TikTok Shop',priceVersion:'v1',currency:'BRL',cycle:'MONTHLY',unitCents:999,
 minQuantity:1,maxQuantity:1,sellable:true,featureEnabled:true,limits:{connections:1}};
const quote=()=>makeQuote(offer,{id:quoteId,context,quantity:1,issuedOn:'2026-12-04',expiresOn:'2026-12-10'});
const period={contractId,storeId:store,provider,chargeId:'pay_001',startOn:'2026-12-01',endExclusive:'2027-01-01',financialState:'confirmed',
 disposition:'retain',evidenceVerified:true};
const obs=(revision,financialState='confirmed',disposition='retain')=>({observationId:'obs'+revision,contractId,chargeId:period.chargeId,
 storeId:store,provider,revision,observedAt:'2026-12-04T13:00:00Z',financialState,disposition,evidenceVerified:true,
 grossCents:999,refundedCents:financialState==='partially_refunded'?100:financialState==='refunded'?999:0});
test('favorable dispute restores covered access via later verified revision',()=>{
 const a=activeVerifiedPeriods([period],store,provider,'2026-12-05',[obs(1),obs(2,'disputed','review'),obs(3)]);
 assert.equal(a.length,1);
});
test('stale event cannot overwrite latest favorable dispute observation',()=>{
 const a=activeVerifiedPeriods([period],store,provider,'2026-12-05',[obs(4),obs(2,'disputed','review'),obs(3)]);
 assert.equal(a.length,1);
});
test('financial reversal denies and subsequent verified compensation restores',()=>{
 assert.equal(activeVerifiedPeriods([period],store,provider,'2026-12-05',[obs(1),obs(2,'reversed','revoke')]).length,0);
 assert.equal(activeVerifiedPeriods([period],store,provider,'2026-12-05',[obs(1),obs(2,'reversed','revoke'),obs(3)]).length,1);
});
test('partial refund may retain coverage; full refund must be revoked by finance policy',()=>{
 assert.equal(activeVerifiedPeriods([period],store,provider,'2026-12-05',[obs(1),obs(2,'partially_refunded','retain')]).length,1);
 assert.equal(activeVerifiedPeriods([period],store,provider,'2026-12-05',[obs(1),obs(2,'refunded','revoke')]).length,0);
});
test('disputed observation leaves access under review',()=>{
 assert.equal(activeVerifiedPeriods([period],store,provider,'2026-12-05',[obs(1),obs(2,'disputed','review')]).length,0);
});
test('conflicting verified finance revisions are rejected',()=>assert.throws(()=>effectiveFinancialObservations(
 [obs(1),obs(1,'refunded','revoke')],store,provider),/FINANCE_REVISION_CONFLICT/));
test('provider and tenant mixing of observations always fails',()=>assert.throws(()=>effectiveFinancialObservations(
 [{...obs(1),provider:sandbox}],store,provider),/FINANCE_SCOPE_MISMATCH/));
test('coverage disjoint periods do not bridge gaps',()=>{
 const periods=[{...period,endExclusive:'2026-12-03'},{...period,chargeId:'pay_002',startOn:'2026-12-20'}];
 assert.equal(activeVerifiedPeriods(periods,store,provider,'2026-12-15').length,0);
});
test('date arithmetic respects last day of month and leap day',()=>{
 assert.equal(dayAfter('2028-02-29'),'2028-03-01');assert.equal(dayAfter('2026-04-30'),'2026-05-01');
 assert.equal(dayAfter('2026-12-31'),'2027-01-01');
});
test('current day not quote issue date defines old contract expiry preflight',()=>{
 const old={id:contractId,storeId:store,provider,serviceCode:offer.serviceCode,status:'canceled',paidUntil:'2026-12-06'};
 assert.throws(()=>makeContractIntent(quote(),operation,[old],'2026-12-04'),/CONTRACT_EXISTS_RECONCILE/);
 assert.equal(makeContractIntent(quote(),operation,[old],'2026-12-08').kind,'recurring');
});
test('all future service fixtures share exact same offer/quote/contract engine',()=>{
 const services=['marketplace.tiktok','marketplace.mercadolivre','marketplace.shopee','marketplace.amazon',
  'messaging.whatsapp','erp.bling','marketing.google','marketing.meta','domain','storage','ai.credits','messaging.credits',
  'video','live_commerce','automations','services.setup'];
 for(const [index,serviceCode] of services.entries()){
  const oneTime=/credits|services\.setup/.test(serviceCode);
  const target={...offer,serviceCode,cycle:oneTime?'ONE_TIME':'MONTHLY'};
  const q=makeQuote(target,{id:quoteId,context,quantity:1,issuedOn:'2026-12-04',expiresOn:'2026-12-10'});
  assert.equal(makeContractIntent(q,operation,[],'2026-12-04').separateSubscription,!oneTime,`${index}: ${serviceCode}`);
 }
});
test('no weakset/browser quote is sufficient for purchase intent',()=>{
 const fromBrowser=JSON.parse(JSON.stringify(quote()));
 assert.throws(()=>makeContractIntent(fromBrowser,operation,[],'2026-12-04'),/QUOTE_NOT_TRUSTED/);
});
test('silent compatibility compares read models without modifying legacy decision',()=>{
 const candidate={storeId:store,provider,serviceCode:'domain',allowed:false,limit:1,used:1,action:'create'};
 const legacy={allowed:true,status:'active',limit:1,used:1};
 const mismatches=compareCommercialAuthority('plan_paid','2026-12-04',legacy,candidate);
 assert.equal(mismatches.length,1);assert.equal(mismatches[0].code,'ACCESS_DIFFERENCE');assert.equal(legacy.allowed,true);
});
test('shadow scenarios cover paid expired trial courtesy suspended cancellation addon quota upgrade refund and overdue',()=>{
 for(const scenario of ['plan_paid','plan_expired','trial','courtesy','store_suspended','cancel','addon',
  'quota_full','upgrade','refund','late_payment']){
  const diff=compareCommercialAuthority(scenario,'2026-12-04',{allowed:false,status:'late',limit:null,used:null},
    {storeId:store,provider,serviceCode:'domain',allowed:false,limit:null,used:null});
  assert.equal(diff.length,0,scenario);
 }
});
test('Postgres write adapter binds store actor account and quote, reads same recovered operation',async()=>{
 const calls=[];
 const intent={operationId:operation,quoteId,storeId:store,actorId:actor,provider};
 const accepted={operationId:operation,idempotencyKey:operation,storeId:store,actorId:actor,provider,
  requestFingerprint:'same',state:'reserved',intent};
 const db={async rpc(name,params){calls.push([name,params]);return {data:name==='commercial_accept_quote'?{
  operationId:operation,reused:false,state:'reserved',quoteId}:accepted,error:null}}};
 const result=await new CommercialPostgresWriteAdapter(db).acceptQuoteAtomic(context,{quoteId,operationId:operation,
  expectedTotalCents:999,expectedPriceVersion:'v1',confirmed:true},'2026-12-04T16:00:00Z');
 assert.equal(result.operationId,operation);assert.equal(calls[0][1].p_store,store);assert.equal(calls[0][1].p_account,provider.accountId);
});
test('Postgres write adapter detects conflicting operation scope returned by database',async()=>{
 const db={async rpc(name){return {data:name==='commercial_accept_quote'?{operationId:operation}:
 {operationId:operation,storeId:'other',actorId:actor,provider,intent:{quoteId}},error:null}}};
 await assert.rejects(()=>new CommercialPostgresWriteAdapter(db).acceptQuoteAtomic(context,{quoteId,operationId:operation,
 expectedTotalCents:999,expectedPriceVersion:'v1',confirmed:true},'2026-12-04T16:00:00Z'),/SCOPE_MISMATCH/);
});
test('consumption adapter delegates only product reservation, never client supplied limit',async()=>{
 const calls=[];const db={async rpc(n,p){calls.push([n,p]);return {data:{reservationId:operation,usedAfter:12,reused:false},error:null}}};
 const a=new CommercialPostgresUsageAdapter(db,actor);
 const output=await a.reserveAtomic({operationId:operation,storeId:store,provider,contractId,grantId:null,
  resource:'products',requestedQuantity:2,limit:999999});
 assert.equal(output.usedAfter,12);assert.equal('limit' in calls[0][1],false);
 await assert.rejects(()=>a.commitAtomic(),/RESOURCE_TRANSACTION_REQUIRED/);
});
test('unsupported meters and unknown grants fail closed',async()=>{
 const db={async rpc(name){return {data:null,error:{message:'missing '+name}}},from(){throw Error('not used')}};
 const a=new CommercialPostgresReadAdapter(db,provider);
 await assert.rejects(()=>a.loadGrants(store,provider),/COMMERCIAL_GRANTS_UNAVAILABLE/);
 const usage=new CommercialPostgresUsageAdapter(db,actor);
 await assert.rejects(()=>usage.reserveAtomic({operationId:operation,storeId:store,provider,resource:'messaging.credits',
  contractId,grantId:null,requestedQuantity:1,limit:10}),/METER_NOT_INTEGRATED/);
});
