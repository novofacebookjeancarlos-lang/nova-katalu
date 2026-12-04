import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRobertoFinancePort} from '../src/features/commercial-core/roberto-compat.server.ts';
import {recoverCommercialOperation} from '../src/features/commercial-core/use-cases.ts';
const sql=readFileSync(new URL('../docs/fundacao/adao/11-commercial-finalization.candidate.sql',import.meta.url),'utf8');
const shop='20000000-0000-4000-8000-000000000001';
const actor='10000000-0000-4000-8000-000000000001';
const operation='b0000000-0000-4000-8000-000000000099';
test('source job is explicit, required, unique and linked to Roberto financial observation',()=>{
 assert.match(sql,/ADD COLUMN source_job_id bigint NOT NULL/);
 assert.match(sql,/FOREIGN KEY\(source_job_id\)[\s\S]*?REFERENCES billing_private\.observations\(job_id\)/);
 assert.match(sql,/commercial_projection_source_job_unique UNIQUE\(source_job_id\)/);
 assert.match(sql,/f\.observation_sequence=NEW\.provider_revision/);
 assert.match(sql,/j\.account_id::text=c\.account_id/);
 assert.doesNotMatch(sql,/source_job_id bigint GENERATED ALWAYS/);
});
test('Roberto is the single financial projection writer',()=>{
 assert.doesNotMatch(sql,/INSERT\s+INTO\s+commercial_private\.financial_observations/i);
 assert.match(sql,/COMMERCIAL_PAYMENT_EVIDENCE_REQUIRED/);
});
test('only Felipe can orchestrate the product save; Adão provides atomic quota primitives',()=>{
 assert.match(sql,/CREATE FUNCTION commercial_private\.commit_product_usage\(/);
 assert.match(sql,/COMMERCIAL_PRODUCT_COUNTER_OUT_OF_SYNC/);
 assert.match(sql,/COMMERCIAL_PRODUCT_MISSING/);
 assert.match(sql,/COMMERCIAL_USAGE_REVERSED/);
 assert.match(sql,/REVOKE EXECUTE ON FUNCTION public\.commercial_reserve_product_creation/);
 assert.doesNotMatch(sql,/CREATE FUNCTION public\.commercial_save_catalog_product_atomic\(/);
 assert.doesNotMatch(sql,/PERFORM public\.save_catalog_product_cost\(/);
 assert.doesNotMatch(sql,/UPDATE\s+public\.variants\s+SET\s+stock/i);
});
test('obsolete alternate TypeScript product adapter is absent',()=>{
 const adapter=readFileSync(new URL('../src/features/commercial-core/persistence.server.ts',import.meta.url),'utf8');
 assert.doesNotMatch(adapter,/class CommercialAtomicProductAdapter\b/);
 assert.doesNotMatch(adapter,/commercial_save_catalog_product_atomic/);
});
test('status read cannot create duplicate payment',async()=>{
 let recovered=0,created=0;
 const finance=createRobertoFinancePort({
 async recover(){recovered++;return {operationId:operation,state:'pending'}},
 async prepare(){created++;throw Error('NO_POST')},async evidence(){return []}
 });
 const provider={environment:'sandbox',accountId:'90000000-0000-4000-8000-000000000001'};
 const context={storeId:shop,actorId:actor,provider,authorized:true};
 const intent={operationId:operation};
 const write={async findAcceptedByIdempotency(){return {operationId:operation,storeId:shop,actorId:actor,provider,intent}}};
 const result=await recoverCommercialOperation(context,operation,write,finance);
 assert.equal(result.financial.state,'pending');assert.equal(recovered,1);assert.equal(created,0);
});
