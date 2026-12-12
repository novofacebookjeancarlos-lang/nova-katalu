import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {evaluateAccess,effectiveFinancialObservations,CommercialPostgresWriteAdapter} from '../src/features/commercial-core/index.ts';
const store='20000000-0000-4000-8000-000000000001';
const contract='30000000-0000-4000-8000-000000000001';
const actor='10000000-0000-4000-8000-000000000001';
const provider={environment:'production',accountId:'90000000-0000-4000-8000-000000000001'};
const context={storeId:store,actorId:actor,provider,authorized:true};
const base={id:contract,storeId:store,serviceCode:'domain',provider,status:'active',financialState:'confirmed',
 cycle:'MONTHLY',contractedCents:499,priceVersion:'v1',providerId:'sub_valid',paidUntil:'2027-01-03',
 cancellationRequestedAt:null,renewalDisabledAt:null,cancellationEffectiveOn:null,
 administrativeSuspended:false,delinquent:false,graceThrough:null,renewalDueOn:'2027-01-04',limits:{domains:1}};
const coverage={contractId:contract,storeId:store,provider,chargeId:'pay_valid',startOn:'2026-12-04',
 endExclusive:'2027-01-04',financialState:'confirmed',disposition:'retain',evidenceVerified:true};
const usage={storeId:store,provider,resource:'domains',used:0,version:'meter-v1'};
const request={storeId:store,serviceCode:'domain',provider,today:'2026-12-25',action:'create',resource:'domains',
 requestedQuantity:1,baseAccessAllowed:true,needsBasePlan:true,featureEnabled:true,
 contracts:[base],coverage:[coverage],grants:[],usage:[usage]};
const observation=(revision,financialState,disposition)=>({observationId:`source-${revision}`,contractId:contract,
 chargeId:'pay_valid',storeId:store,provider,revision,observedAt:`2026-12-${String(revision+10).padStart(2,'0')}T12:00:00Z`,
 financialState,disposition,evidenceVerified:true,grossCents:499,refundedCents:0});
const sql07=readFileSync(new URL('../docs/fundacao/adao/07-commercial-core.pg17.candidate.sql',import.meta.url),'utf8');
const sql11=readFileSync(new URL('../docs/fundacao/adao/11-commercial-finalization.candidate.sql',import.meta.url),'utf8');
const sql09=readFileSync(new URL('../docs/fundacao/adao/09-subscriptions-index-replacement.candidate.sql',import.meta.url),'utf8');

test('recent financial review overrides an older paid observation',()=>{
 const obs=[observation(1,'confirmed','retain'),observation(2,'disputed','review')];
 const result=evaluateAccess({...request,financialObservations:obs});
 assert.equal(result.allowed,false);assert.equal(result.reason,'under_review');
});
test('recent refund review denies creation until an adjudicated decision',()=>{
 const obs=[observation(1,'confirmed','retain'),observation(2,'partially_refunded','review')];
 assert.equal(evaluateAccess({...request,financialObservations:obs}).allowed,false);
});
test('favorable dispute is recoverable only from a later confirmed source',()=>{
 const obs=[observation(1,'confirmed','retain'),observation(2,'disputed','review'),observation(3,'confirmed','retain')];
 assert.equal(evaluateAccess({...request,financialObservations:obs}).allowed,true);
});
test('financial observations with another account cannot be used',()=>{
 const bad={...observation(3,'confirmed','retain'),provider:{...provider,accountId:'other'}};
 assert.throws(()=>effectiveFinancialObservations([bad],store,provider),/FINANCE_SCOPE_MISMATCH/);
});
test('same financial revision with conflicting facts fails closed',()=>{
 const a=observation(3,'confirmed','retain'),b={...a,observationId:'conflicting',disposition:'review'};
 assert.throws(()=>effectiveFinancialObservations([a,b],store,provider),/FINANCE_REVISION_CONFLICT/);
});
test('quote issuance PLpgSQL variable cannot shadow SQL relation alias',()=>{
 assert.match(sql11,/SELECT offer_row\.\* INTO selected_offer FROM commercial_private\.offers AS offer_row/);
 assert.doesNotMatch(sql11,/SELECT\s+o\.\*\s+INTO\s+o\b/);
});
test('Roberto is sole economic projection writer',()=>{
 assert.doesNotMatch(sql07+sql11,/INSERT\s+INTO\s+commercial_private\.financial_observations/i);
 assert.doesNotMatch(sql07+sql11,/CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+commercial_private\.project_verified_charge/i);
 assert.match(sql11,/ADD COLUMN source_job_id bigint NOT NULL/);
 assert.doesNotMatch(sql11,/source_job_id bigint GENERATED ALWAYS AS/);
 assert.match(sql11,/ADD CONSTRAINT commercial_projection_source_job_fk FOREIGN KEY\(source_job_id\)/);
 assert.match(sql11,/ADD CONSTRAINT commercial_projection_source_job_unique UNIQUE\(source_job_id\)/);
 assert.match(sql11,/f\.observation_sequence=NEW\.provider_revision/);
});
test('latest finance read uses serialized Roberto observation sequence',()=>{
 assert.match(sql11,/ORDER BY s\.id,ch\.provider_payment_id,f\.observation_sequence DESC/);
 assert.match(sql11,/commercial_private\.current_financial_evidence/);
 assert.match(sql11,/latest\.result='applied'/);
});
test('product writer remains Felipe; Adão provides only private quota primitives',()=>{
 assert.match(sql07,/CREATE FUNCTION commercial_private\.reserve_product_creation\(/);
 assert.match(sql11,/CREATE FUNCTION commercial_private\.commit_product_usage\(/);
 assert.match(sql11,/COMMERCIAL_PRODUCT_COUNTER_OUT_OF_SYNC/);
 assert.match(sql11,/REVOKE EXECUTE ON FUNCTION public\.commercial_reserve_product_creation/);
 assert.doesNotMatch(sql11,/CREATE FUNCTION public\.commercial_save_catalog_product_atomic\(/);
 assert.doesNotMatch(sql11,/PERFORM public\.save_catalog_product_cost\(/);
 assert.doesNotMatch(sql11,/UPDATE\s+public\.variants\s+SET\s+stock/i);
});
test('legacy index drop is guarded by structural checks',()=>{
 assert.match(sql09,/indisvalid/);assert.match(sql09,/indisready/);
 assert.match(sql09,/indnkeyatts/);assert.match(sql09,/method<>'btree'/);
 assert.match(sql09,/pg_depend/);
});
test('historical contract can be bound only by verified source job',async()=>{
 const calls=[];const a=new CommercialPostgresWriteAdapter({async rpc(name,params){calls.push([name,params]);return {data:true,error:null};}});
 await a.bindVerifiedContract(context,contract,42);
 assert.equal(calls[0][0],'commercial_bind_verified_contract');
 assert.equal(calls[0][1].p_store,store);
 await assert.rejects(a.bindVerifiedContract(context,contract,0),/COMMERCIAL_JOB_ID_INVALID/);
 assert.equal(calls.length,1);
});
