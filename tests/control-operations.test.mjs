import {test} from "node:test";
import assert from "node:assert/strict";
import {advancedOperation} from "../src/features/control/operations-contracts.ts";
import {fullPixRefundEligible} from "../src/features/control/refund-policy.ts";
const target="10000000-0000-4000-8000-000000000001";
test("privilege and provider changes reject missing confirmation and malformed input",()=>{
 assert.equal(advancedOperation.safeParse({op:"grant_admin",target,reason:"motivo"}).success,true);
 assert.equal(advancedOperation.safeParse({op:"grant_admin",target,reason:"motivo",actor:target}).success,false);
 assert.equal(advancedOperation.safeParse({op:"schedule_upgrade",shop:target,selection:"catalogo.150.5.0.0",expectedTotalCents:1790,priceVersion:"v2",reason:"motivo",confirmed:false}).success,false);
 assert.equal(advancedOperation.safeParse({op:"refund",payment:"../payment",confirmation:"../payment",expectedAmountCents:100,reason:"motivo"}).success,false);
});
test("refund is only full, received Pix with known empty history",()=>{
 const payment={billingType:"PIX",status:"RECEIVED",value:14.90};
 assert.equal(fullPixRefundEligible(payment,1490,{data:[],hasMore:false,totalCount:0}),true);
 for(const remote of [{...payment,status:"REFUND_REQUESTED"},{...payment,billingType:"BOLETO"},{...payment,split:[{}]}])assert.equal(fullPixRefundEligible(remote,1490,{data:[]}),false);
 assert.equal(fullPixRefundEligible(payment,100,{data:[]}),false);
 assert.equal(fullPixRefundEligible(payment,1490,{data:[{}]}),false);
 assert.equal(fullPixRefundEligible(payment,1490,{}),false);
});
