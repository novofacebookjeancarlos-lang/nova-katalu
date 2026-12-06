import {test} from "node:test";
import assert from "node:assert/strict";
import {durableBillingEnabled,validateBillingJob,executeBillingJob,canReconcileUpgradeCancellations,canCreateCommercialQuote} from "../src/features/platform-subscription/billing-durable-policy.ts";
const job={id:"1",leaseId:"10000000-0000-4000-8000-000000000001",kind:"payment",eventKey:"evt_1",eventType:"PAYMENT_RECEIVED",paymentId:"pay_1",storeId:null};
test("modo durável exige identidade da conta e cancelamento permanece restrito ao sandbox",()=>{
 assert.equal(durableBillingEnabled({}),false);
 assert.equal(durableBillingEnabled({BILLING_DURABLE_EVENTS_ENABLED:"true"}),false);
 assert.equal(durableBillingEnabled({ASAAS_PLATFORM_ACCOUNT_ID:"fixture"}),false);
 assert.equal(durableBillingEnabled({ASAAS_PLATFORM_ACCOUNT_ID:"fixture",ASAAS_PLATFORM_WALLET_ID:"fixture"}),true);
 assert.equal(canReconcileUpgradeCancellations("sandbox"),true);
 assert.equal(canReconcileUpgradeCancellations("production"),false);
 assert.equal(canReconcileUpgradeCancellations("unknown"),false);
});
test("não processa envelope de job inválido ou de outro tipo",()=>{
 assert.deepEqual(validateBillingJob(job,"payment"),job);
 assert.throws(()=>validateBillingJob({...job,paymentId:"../../bad"},"payment"));
 assert.throws(()=>validateBillingJob({...job,id:1},"payment"));
 assert.throws(()=>validateBillingJob(job,"domain"));
});
test("falha do pagamento é retentável; divergência é quarentenada sem dados sensíveis",async()=>{
 for(const [error,result,code] of [["db password secret","retry","PAYMENT_RECONCILE"],["BILLING_IDENTITY_MISMATCH","quarantine","IDENTITY_MISMATCH"],["BILLING_STATUS_REVIEW","retry","STATUS_REVIEW"]]){
  assert.equal(await executeBillingJob(job,{perform:async()=>{throw Error(error)},finish:async(j,r,c)=>{assert.equal(r,result);assert.equal(c,code);return true}}),false);
 }
});
test("efeito externo falho não altera confirmação do job financeiro; lease perdido não confirma",async()=>{
 const domain={...job,kind:"domain",eventKey:"store:1",eventType:null,paymentId:null,storeId:"10000000-0000-4000-8000-000000000002"};
 const results=await Promise.all([
  executeBillingJob(job,{perform:async()=>{},finish:async(j,r,c)=>{assert.equal(r,"done");assert.equal(c,null);return true}}),
  executeBillingJob(domain,{perform:async()=>{throw Error("R2 offline")},finish:async(j,r,c)=>{assert.equal(r,"retry");assert.equal(c,"EFFECT_RETRY");return true}}),
 ]);
 assert.deepEqual(results,[true,false]);
 await assert.rejects(executeBillingJob(job,{perform:async()=>{},finish:async()=>false}),/BILLING_LEASE_LOST/);
});

test("produção exige autorização separada e fila financeira pronta", () => {
 assert.equal(canCreateCommercialQuote("sandbox",{BILLING_COMMERCIAL_GATEWAY_ENABLED:"true"}),false);
 assert.equal(canCreateCommercialQuote("sandbox",{BILLING_CANONICAL_BUNDLE_ENABLED:"true"}),false);
 const base = {BILLING_CANONICAL_BUNDLE_ENABLED:"true",ASAAS_PLATFORM_ACCOUNT_ID:"fixture",ASAAS_PLATFORM_WALLET_ID:"fixture"};
 assert.equal(canCreateCommercialQuote("sandbox", base), true);
 assert.equal(canCreateCommercialQuote("production", base), false);
 const ready = {...base, BILLING_COMMERCIAL_GATEWAY_PRODUCTION_ENABLED:"true",
   ASAAS_PLATFORM_ACCOUNT_ID:"fixture", ASAAS_PLATFORM_WALLET_ID:"fixture",
   ASAAS_WEBHOOK_TOKEN:"fixture-token-long-enough"};
 assert.equal(canCreateCommercialQuote("production", ready), true);
 for (const [key,value] of [
   ["BILLING_CANONICAL_BUNDLE_ENABLED","false"],["ASAAS_PLATFORM_ACCOUNT_ID",""],["ASAAS_PLATFORM_WALLET_ID",""],["ASAAS_WEBHOOK_TOKEN","short"],
   ["BILLING_DURABLE_DRAIN_ENABLED","false"],["BILLING_RECONCILE_ENABLED","false"],
   ["BILLING_NEW_CONTRACTS_ENABLED","false"],["BILLING_COMMERCIAL_GATEWAY_PRODUCTION_ENABLED","false"]
 ]) assert.equal(canCreateCommercialQuote("production", {...ready,[key]:value}), false);
 assert.equal(canCreateCommercialQuote("unknown", ready), false);
});


test("janela controlada disponibiliza o checkout canônico sem habilitar outras contratações", () => {
 const env = {
   BILLING_CANONICAL_BUNDLE_ENABLED:"false", BILLING_CONTROLLED_INITIAL_SALE_ENABLED:"true",
   BILLING_NEW_CONTRACTS_ENABLED:"false", BILLING_COMMERCIAL_GATEWAY_PRODUCTION_ENABLED:"false",
   BILLING_DURABLE_DRAIN_ENABLED:"true", BILLING_RECONCILE_ENABLED:"true",
   ASAAS_PLATFORM_ACCOUNT_ID:"fixture", ASAAS_PLATFORM_WALLET_ID:"fixture",
   ASAAS_WEBHOOK_TOKEN:"fixture-token-long-enough",
 };
 assert.equal(canCreateCommercialQuote("production",env),true);
 assert.equal(canCreateCommercialQuote("sandbox",env),false);
 assert.equal(canCreateCommercialQuote("production",{...env,BILLING_CONTROLLED_INITIAL_SALE_ENABLED:"false"}),false);
 assert.equal(canCreateCommercialQuote("production",{...env,BILLING_DURABLE_DRAIN_ENABLED:"false"}),false);
});
