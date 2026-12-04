import {test} from "node:test";
import assert from "node:assert/strict";
import {verifyPaymentProof} from "../src/features/storefront-checkout/payment-proof.ts";
const orderId="12345678-aaaa-4aaa-8aaa-123456789012";
const payment={id:"987654321",external_reference:orderId,collector_id:"5511",
 transaction_amount:123.45,currency_id:"BRL",live_mode:true,payment_method_id:"pix",
 payment_type_id:"bank_transfer",order:{id:"7711"}};
const attempt={payment_mode:"pix",creation_started_at:"2026-12-04T10:00:00Z",
 preference_id:null,pix_payment_id:"987654321",card_payment_id:null,
 merchant_user_id:"5511",provider_environment:"production"};
const input={payment,attempt,orderId,totalCents:12345,merchantId:"5511",environment:"production"};
test("exact seller/order/amount/currency/mode/environment and persisted payment ID proves embedded Pix",()=>{
 assert.deepEqual(verifyPaymentProof(input),{valid:true,paymentId:"987654321",mode:"pix"});
 for(const change of [
  {payment:{...payment,collector_id:"999"}},{payment:{...payment,external_reference:"other"}},
  {payment:{...payment,currency_id:"USD"}},{payment:{...payment,transaction_amount:123.46}},
  {payment:{...payment,live_mode:false}},
  {attempt:{...attempt,merchant_user_id:"999"}},
  {attempt:{...attempt,provider_environment:"sandbox"}},
  {attempt:{...attempt,pix_payment_id:"other"}},
  {attempt:{...attempt,creation_started_at:null}},
  {attempt:null},
 ]) assert.equal(verifyPaymentProof({...input,...change}).valid,false);
});
test("creation_started_at alone NEVER proves Pix or card ownership",()=>{
 assert.equal(verifyPaymentProof({...input,attempt:{...attempt,pix_payment_id:null}}).valid,false);
 const cardPayment={...payment,payment_method_id:"visa",payment_type_id:"credit_card"};
 const card={...attempt,payment_mode:"card",pix_payment_id:null,card_payment_id:null};
 assert.equal(verifyPaymentProof({...input,payment:cardPayment,attempt:card}).valid,false);
 assert.equal(verifyPaymentProof({...input,payment:cardPayment,attempt:{...card,card_payment_id:payment.id}}).valid,true);
});
test("uncertain embedded payment requires independent single-result provider recovery",()=>{
 const unresolved={...input,attempt:{...attempt,pix_payment_id:null}};
 const recovery={confirmedSingleResult:true,paymentId:payment.id,orderId,merchantId:"5511",mode:"pix"};
 assert.equal(verifyPaymentProof({...unresolved,uniqueRecovery:recovery}).valid,true);
 for(const override of [{paymentId:"other"},{merchantId:"another"},{orderId:"another"},{mode:"card"}]){
  assert.equal(verifyPaymentProof({...unresolved,uniqueRecovery:{...recovery,...override}}).valid,false);
 }
});
test("Checkout Pro requires persisted preference AND merchant-order evidence of same payment",()=>{
 const pro={...attempt,payment_mode:"pro",pix_payment_id:null,preference_id:"PREF-1234"};
 const merchantOrder={id:"7711",preference_id:"PREF-1234",
   external_reference:orderId,payments:[{id:"987654321"}]};
 const valid={...input,attempt:pro,merchantOrder};
 assert.deepEqual(verifyPaymentProof(valid),{valid:true,paymentId:"987654321",mode:"pro"});
 for(const invalid of [
  {merchantOrder:{...merchantOrder,preference_id:"OTHER"}},
  {merchantOrder:{...merchantOrder,payments:[]}},
  {merchantOrder:{...merchantOrder,external_reference:"other"}},
  {payment:{...payment,order:{id:"wrong"}}},
  {attempt:{...pro,preference_id:null}}, {merchantOrder:null}
 ])assert.equal(verifyPaymentProof({...valid,...invalid}).valid,false);
});

test("missing provider live_mode or merchant order external reference must not settle",()=>{
 assert.equal(verifyPaymentProof({...input,payment:{...payment,live_mode:undefined}}).valid,false);
 const pro={...attempt,payment_mode:"pro",pix_payment_id:null,preference_id:"PREF-1234"};
 const missingMerchantReference={
   id:"7711",preference_id:"PREF-1234",payments:[{id:"987654321"}],
 };
 assert.equal(verifyPaymentProof({...input,attempt:pro,merchantOrder:missingMerchantReference}).valid,false);
});
