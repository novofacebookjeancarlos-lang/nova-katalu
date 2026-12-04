import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CommercialAtomicProductAdapter} from '../src/features/commercial-core/persistence.server.ts';
import {createRobertoFinancePort} from '../src/features/commercial-core/roberto-compat.server.ts';
import {recoverCommercialOperation} from '../src/features/commercial-core/use-cases.ts';
const sql=readFileSync(new URL('../docs/fundacao/adao/11-commercial-finalization.candidate.sql',import.meta.url),'utf8');
const shop='20000000-0000-4000-8000-000000000001';
const actor='10000000-0000-4000-8000-000000000001';
const product='30000000-0000-4000-8000-000000000099';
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
test('product save serializes quota and consumption, not stock',()=>{
 assert.match(sql,/CREATE FUNCTION public\.commercial_save_catalog_product_atomic/);
 assert.match(sql,/receipt:=commercial_private\.reserve_product_creation/);
 assert.match(sql,/commercial_private\.commit_product_usage/);
 assert.match(sql,/commercial_product_reservation_once/);
 assert.match(sql,/COMMERCIAL_PRODUCT_OPERATION_CONFLICT/);
 assert.doesNotMatch(sql,/UPDATE\s+public\.variants\s+SET\s+stock/i);
});
test('merchant saves through one RPC without separate reservation/commit',async()=>{
 const calls=[];
 const db={async rpc(name,args){calls.push({name,args});return {data:{productId:product,created:true,reused:false},error:null}}};
 const a=new CommercialAtomicProductAdapter(db);
 const result=await a.save({storeId:shop,actorId:actor,productId:product,categoryId:null,name:'T',
 description:'',priceCents:100,photos:[],options:[],sku:null,barcode:null,promotionalCents:null,
 costCents:null,operationId:operation,create:true});
 assert.equal(calls.length,1);
 assert.equal(calls[0].name,'commercial_save_catalog_product_atomic');
 assert.equal(calls[0].args.p_operation,operation);
 assert.equal(result.created,true);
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
