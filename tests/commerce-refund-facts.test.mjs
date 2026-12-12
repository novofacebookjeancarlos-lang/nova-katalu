import {test} from 'node:test';
import assert from 'node:assert/strict';
import {verifiedRefundFacts,RefundEvidenceError} from '../src/features/storefront-checkout/refund-facts.ts';
test('partial approved refunds are monetary facts, not physical returns',()=>{
 const actual=verifiedRefundFacts([{id:'r01',status:'approved',amount:10.5}],2000,'approved','partially_refunded');
 assert.equal(actual.approvedCents,1050);assert.deepEqual(actual.facts,[{id:'r01',status:'approved',amountCents:1050}]);
});
test('full refund validated with exact amount',()=>{
 const actual=verifiedRefundFacts([{id:'r02',status:'approved',amount:20}],2000,'refunded');
 assert.equal(actual.approvedCents,2000);
});
test('refund evidence missing, duplicate or exceeding amount is rejected',()=>{
 for(const f of [null,[],[{id:'x',status:'approved',amount:20}],
  [{id:'x',status:'approved',amount:5},{id:'x',status:'approved',amount:6}]]){
   assert.throws(()=>verifiedRefundFacts(f,2000,'approved','partially_refunded'),RefundEvidenceError);
 }
});
test('unknown provider refund statuses cannot be silently accepted',()=>{
 assert.throws(()=>verifiedRefundFacts([{id:'r03',status:'unknown',amount:5}],2000,'approved'),RefundEvidenceError);
});

test("refunded provider payment cannot have zero or missing refund facts",()=>{
 assert.throws(()=>verifiedRefundFacts([],2000,"refunded"),RefundEvidenceError);
 assert.throws(()=>verifiedRefundFacts(null,2000,"refunded"),RefundEvidenceError);
});
