import {test} from "node:test";
import assert from "node:assert/strict";
import {sandboxPaymentEnabled,verifySandboxPayment,sandboxConfirmPath} from "../src/features/control/sandbox-payment-policy.ts";
const ref="abcdefghijklmnopqrst",url="https://"+ref+".supabase.co";
const env={CONTROL_ASAAS_SANDBOX_ENABLED:"true",ASAAS_MODE:"sandbox",ASAAS_SANDBOX_KEY:"fixture",CONTROL_SANDBOX_PROJECT_REF:ref,SUPABASE_URL:url};
test("sandbox cannot run on production project or credentials or mixed frontend",()=>{
 assert.equal(sandboxPaymentEnabled(env,url),true);
 for(const patch of [{CONTROL_ASAAS_SANDBOX_ENABLED:"false"},{ASAAS_MODE:"production"},{ASAAS_PRODUCTION_KEY:"fixture"},{ASAAS_SANDBOX_KEY:""},{CONTROL_SANDBOX_PROJECT_REF:"kzimrbknxnmczssirguu"},{SUPABASE_URL:"https://kzimrbknxnmczssirguu.supabase.co"}])
  assert.equal(sandboxPaymentEnabled({...env,...patch},url),false);
 assert.equal(sandboxPaymentEnabled(env,"https://kzimrbknxnmczssirguu.supabase.co"),false);
});
const raw={id:"pay_fixture",customer:"cus_fixture",subscription:"sub_fixture",value:14.9,billingType:"PIX",dueDate:"2026-12-08",status:"PENDING"};
const local={storeId:"fixture",amountCents:1490,customerId:"cus_fixture",subscriptionId:"sub_fixture",reference:null,status:"pending",environment:"sandbox",dueOn:"2026-12-08"};
test("sandbox confirmation validates same canonical payment and refuses mismatches",()=>{
 assert.equal(verifySandboxPayment(raw,raw.id,local,1490).status,"PENDING");
 for(const patch of [{id:"pay_other"},{customer:"cus_other"},{subscription:"sub_other"},{value:1},{dueDate:"2026-12-09"},{billingType:"CREDIT_CARD"},{status:"REFUNDED"},{deleted:true}])
  assert.throws(()=>verifySandboxPayment({...raw,...patch},raw.id,local,1490));
 assert.throws(()=>verifySandboxPayment(raw,raw.id,{...local,environment:"production"},1490));
 assert.throws(()=>verifySandboxPayment(raw,raw.id,local,1500));
 assert.equal(sandboxConfirmPath(raw.id),"/sandbox/payment/pay_fixture/confirm");
 assert.throws(()=>sandboxConfirmPath("../payment"));
});
