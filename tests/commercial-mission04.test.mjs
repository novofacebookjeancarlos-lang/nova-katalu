import test from 'node:test';
import assert from 'node:assert/strict';
import {CommercialPostgresReadAdapter,CommercialPostgresWriteAdapter,CommercialPostgresUsageAdapter,
 createRobertoFinancePort,CommercialRobertoProjectionAdapter,issueCommercialQuote,
 compareLiveCommercialAuthority,merchantCommercialCard,moneyBRL} from '../src/features/commercial-core/index.ts';
const shop='11111111-1111-4111-8111-111111111111',actor='22222222-2222-4222-8222-222222222222';
const offerId='33333333-3333-4333-8333-333333333333',quoteId='44444444-4444-4444-8444-444444444444';
const op='55555555-5555-4555-8555-555555555555', contractId='66666666-6666-4666-8666-666666666666';
const provider={environment:'sandbox',accountId:'11111111-1111-4111-8111-111111111111'};
const ctx={storeId:shop,actorId:actor,provider,authorized:true};
const offerRow={id:offerId,service_code:'domain',price_version:'domain-v1',label:'Domínio próprio',currency:'BRL',
 cycle:'MONTHLY',unit_cents:499,min_quantity:1,max_quantity:1,sellable:true,feature_enabled:true,limits:{domains:1}};
const quoteRow={id:quoteId,store_id:shop,actor_id:actor,offer_id:offerId,service_code:'domain',
 price_version:'domain-v1',currency:'BRL',cycle:'MONTHLY',quantity:1,unit_cents:499,total_cents:499,
 issued_on:'2026-12-04',expires_on:'2026-12-07',limits:{domains:1}};
const intent={operationId:op,quoteId,storeId:shop,actorId:actor,provider,id:op,externalReference:'katalu-commercial-'+op,
 offerId,serviceCode:'domain',priceVersion:'domain-v1',amountCents:499,currency:'BRL',idempotencyKey:op,
 kind:'recurring',separateSubscription:true};
const accepted={operationId:op,idempotencyKey:op,storeId:shop,actorId:actor,provider,requestFingerprint:'h',intent,state:'reserved'};
const quoteDB=(calls=[],overrides={})=>({async rpc(name,args){calls.push([name,args]);if(name==='commercial_create_quote')return {data:{quoteId},error:null};
 if(name==='commercial_read_quote')return {data:overrides.quote??quoteRow,error:null};
 if(name==='commercial_read_offer')return {data:overrides.offer??offerRow,error:null};
 if(name==='commercial_read_operation')return {data:accepted,error:null};
 if(name==='commercial_accept_quote')return {data:{operationId:op},error:null};
 return {data:null,error:{message:'missing'}};}});
test('server persists quote and re-reads immutable price; never sends price from browser',async()=>{
 const calls=[];const adapter=new CommercialPostgresWriteAdapter(quoteDB(calls));
 const q=await adapter.createQuoteAtomic(ctx,offerId,1,'2026-12-07');assert.equal(q.totalCents,499);
 assert.equal(calls[0][0],'commercial_create_quote');assert.equal(calls[0][1].p_actor,actor);
 assert.ok(!('p_amount_cents' in calls[0][1]));
});
test('quote read detects changed immutable amount even if server supplied a malformed response',async()=>{
 const read=new CommercialPostgresReadAdapter(quoteDB([],{quote:{...quoteRow,unit_cents:499,total_cents:499,limits:{domains:2}}}),provider);
 await assert.rejects(()=>read.loadQuoteById(ctx,quoteId),/INTEGRITY_FAILED/);
});
test('contract read requires verified per-contract account binding',async()=>{
 const db={async rpc(){return {data:[{id:contractId,storeId:shop,provider:{environment:'production',accountId:provider.accountId},
 serviceCode:'plan',status:'active',cycle:'MONTHLY',limits:{products:10}}],error:null}}};
 await assert.rejects(()=>new CommercialPostgresReadAdapter(db,provider).loadContracts(shop,provider),/SCOPE_MISMATCH/);
});
test('contracts with valid scope include terms, no fabricated limits',async()=>{
 const row={id:contractId,storeId:shop,provider,serviceCode:'plan',status:'active',cycle:'MONTHLY',limits:{products:50}};
 const db={async rpc(){return {data:[row],error:null}}};
 const contracts=await new CommercialPostgresReadAdapter(db,provider).loadContracts(shop,provider);
 assert.equal(contracts[0].limits.products,50);
});
test('grants verify provider and tenant',async()=>{
 const db={async rpc(){return {data:[{storeId:'other',provider,kind:'trial'}],error:null}}};
 await assert.rejects(()=>new CommercialPostgresReadAdapter(db,provider).loadGrants(shop,provider),/SCOPE_MISMATCH/);
});
test('usage absent returns empty, not fabricated zero',async()=>{
 const db={async rpc(){return {data:[],error:null}}};
 assert.deepEqual(await new CommercialPostgresReadAdapter(db,provider).loadUsage(shop,provider),[]);
});
test('legacy paid_until requires a verified single contract',async()=>{
 const calls=[];const db={async rpc(name,params){calls.push([name,params]);return {data:name==='commercial_verify_legacy_contract',error:null}}};
 const allowed=await new CommercialPostgresReadAdapter(db,provider).verifyLegacyPaidUntil(shop,contractId,provider);
 assert.equal(allowed,true);assert.equal(calls[0][1].p_contract,contractId);
});
test('usage commit calls SQL with stable product identity in external resource transaction',async()=>{
 const calls=[];const db={async rpc(name,params){calls.push([name,params]);return {data:true,error:null}}};
 const a=new CommercialPostgresUsageAdapter(db,actor);
 await a.commitAtomic(quoteId,op,offerId);
 assert.equal(calls[0][0],'commercial_commit_product_usage');assert.equal(calls[0][1].p_product,offerId);
});
test('usage commit refuses missing product; stale release uses SQL, no trust in UI',async()=>{
 const calls=[];const db={async rpc(name,params){calls.push(name);return {data:true,error:null}}};
 const a=new CommercialPostgresUsageAdapter(db,actor);
 await assert.rejects(()=>a.commitAtomic(quoteId,op),/RESOURCE_TRANSACTION_REQUIRED/);
 await a.releaseAtomic(quoteId,op);
 assert.deepEqual(calls,['commercial_release_usage']);
});
test('finance preparation attempts recovery BEFORE any new provider reservation',async()=>{
 let recover=0,prepare=0;const f=createRobertoFinancePort({
  async recover(){recover++;return {operationId:op,state:'pending'};},
  async prepare(){prepare++;throw Error('POST_NOT_ALLOWED');},async evidence(){return []}});
 const result=await f.prepareIntent(intent);assert.equal(result.state,'pending');assert.equal(prepare,0);assert.equal(recover,1);
});
test('lost provider response retries only recovery before returning status',async()=>{
 let recover=0,prepare=0;const f=createRobertoFinancePort({
  async recover(){return ++recover===1?null:{operationId:op,state:'reconciling'};},
  async prepare(){prepare++;throw Error('timeout');},async evidence(){return []}});
 assert.equal((await f.prepareIntent(intent)).state,'reconciling');assert.equal(prepare,1);assert.equal(recover,2);
});
test('financial fact projection cannot invent paid state or bypass evidence job',async()=>{
 let args;const d={async rpc(name,p){args=[name,p];return {data:true,error:null}}};
 const bridge=new CommercialRobertoProjectionAdapter(d);
 const fact={terms:{contractId,storeId:shop,accountId:provider.accountId,environment:provider.environment},
  source:'verified_provider_read',chargeId:'pay_a',reconciliation:'applied',coverage:{start:'2026-12-04',endExclusive:'2027-01-04'}};
 assert.equal(await bridge.project(fact,72),'projected');assert.equal(args[1].p_job,72);
 assert.ok(!('p_financial_state' in args[1]));
 assert.equal(await bridge.project({...fact,reconciliation:'review'},73),'review');
});
test('finance projection rejects non-server facts and missing source',async()=>{
 const bridge=new CommercialRobertoProjectionAdapter({async rpc(){throw Error('MUST_NOT_CALL')}});
 await assert.rejects(()=>bridge.project({source:'client',chargeId:'pay'},1),/ROBERTO_FACT_INVALID/);
});
test('shadow runs actual legacy RPC set but cannot change entitlements',async()=>{
 const calls=[];const db={async rpc(name){calls.push(name);return {data:name==='merchant_plan_limits'?{maxProducts:50,maxPhotos:5,productCount:1}:
 name==='personalized_billing_status'?'current':true,error:null}}};
 const stub={loadContracts:async()=>[],loadCoverage:async()=>[],loadGrants:async()=>[],loadUsage:async()=>[]};
 const x=await compareLiveCommercialAuthority(ctx,{serviceCode:'plan',today:'2026-12-04',action:'read',
  featureEnabled:true,needsBasePlan:false},db,stub,async()=>{});
 assert.equal(calls.length,5);assert.equal(x.source,'legacy');assert.ok(x.differences.length>0);
});
test('merchant cards show contracted cents not current offer price',()=>{
 const offer={id:offerId,serviceCode:'domain',priceVersion:'v2',name:'Domínio',currency:'BRL',cycle:'MONTHLY',
 unitCents:999,minQuantity:1,maxQuantity:1,sellable:true,featureEnabled:true,limits:{domains:1}};
 const view=merchantCommercialCard(offer,{...accepted,serviceCode:'domain',contractedCents:499,
 status:'active',administrativeSuspended:false,renewalDueOn:'2027-01-04',renewalDisabledAt:null},null);
 assert.equal(view.priceText,'R$ 4,99');assert.equal(moneyBRL(999),'R$ 9,99');
});
