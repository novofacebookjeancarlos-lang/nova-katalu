import {test} from "node:test";
import assert from "node:assert/strict";
import {parseAsaasEvent,receiveAsaasWebhook} from "../src/features/platform-subscription/asaas-webhook-contract.ts";
import {billingControls} from "../src/features/platform-subscription/billing-durable-policy.ts";
import {normalizePayment,requiredAccount} from "../src/features/platform-subscription/asaas-verified-payment.ts";
import {classifyFinancialStatus,verifiedCoverageAt} from "../src/features/platform-subscription/financial-facts.ts";
import {runBoundedWorkers,boundedInteger} from "../src/lib/durable-events.ts";
const account="10000000-0000-4000-8000-000000000001",wallet="10000000-0000-4000-8000-000000000002";
const at="2026-12-04T12:00:00Z";
const payment={id:"pay_test",customer:"cus_test",subscription:"sub_test",billingType:"PIX",value:50,dueDate:"2026-12-04",status:"RECEIVED"};
const money=cents=>({cents,currency:"BRL"});
const terms={storeId:"shop-a",accountId:account,environment:"sandbox",contractId:"contract-a",offerId:"offer",quoteId:"quote",priceVersion:"1",operationId:"op",idempotencyKey:"key",externalReference:"reference",price:money(5000),cadence:"monthly",method:"pix_monthly"};
const fact=(patch={})=>({terms,chargeId:"pay_1",observationId:"obs1",observedAt:at,state:"received",original:money(5000),confirmed:money(5000),returned:money(0),coverage:{start:"2026-12-01",endExclusive:"2027-01-01"},source:"verified_provider_read",reconciliation:"applied",...patch});
test("conta autenticada e namespaces internos reservados",()=>{
 const event={id:"evt_test",event:"PAYMENT_RECEIVED",payment:{id:"pay_test"},account:{id:account,ownerId:null}};
 assert.equal(parseAsaasEvent(event).accountId,account);
 assert.throws(()=>parseAsaasEvent({...event,account:{id:"forged"}}));
 assert.throws(()=>parseAsaasEvent({...event,id:"replay-v2:fake"}));
 assert.throws(()=>requiredAccount(undefined));
 assert.equal(requiredAccount(account),account);
});
test("commit confirmado seguido de falha na resposta permite repetir sem novo efeito (mock)",async()=>{
 const accepted=new Set();let first=true;
 const token="synthetic-webhook-token-at-least-24";
 const request=()=>new Request("https://example.test",{method:"POST",headers:{"asaas-access-token":token},body:JSON.stringify({id:"evt_one",event:"PAYMENT_RECEIVED",payment:{id:"pay_test"}})});
 const accept=async e=>{accepted.add(e.id);if(first){first=false;throw Error("lost response")}};
 assert.equal((await receiveAsaasWebhook(request(),token,r=>r.json(),accept)).status,503);
 assert.equal((await receiveAsaasWebhook(request(),token,r=>r.json(),accept)).status,200);
 assert.equal(accepted.size,1);
});
test("fechar admissão não interrompe drenagem nem reconciliação",()=>{
 const env={ASAAS_PLATFORM_ACCOUNT_ID:account,ASAAS_PLATFORM_WALLET_ID:wallet,BILLING_DURABLE_EVENTS_ENABLED:"false",BILLING_NEW_CONTRACTS_ENABLED:"false"};
 const flags=billingControls(env);assert.equal(flags.admit,true);assert.equal(flags.drain,true);assert.equal(flags.reconcile,true);assert.equal(flags.newContracts,false);assert.equal(flags.effects,false);
 assert.equal(billingControls({...env,BILLING_DURABLE_DRAIN_ENABLED:"false"}).drain,false);
});
test("normalização preserva valor original e soma exclusivamente estornos DONE",()=>{
 const p=normalizePayment({...payment,originalValue:49,refunds:[{value:10,status:"DONE",description:"PRIVATE",transactionReceiptUrl:"https://private.test"},{value:5,status:"PENDING"},{value:4,status:"CANCELLED"}],status:"PARTIALLY_REFUNDED"},payment.id,at);
 assert.equal(p.amountCents,5000);assert.equal(p.originalAmountCents,4900);assert.equal(p.refundDoneCents,1000);
 assert.deepEqual(p.refundItems,[{cents:1000,status:"DONE"},{cents:500,status:"PENDING"},{cents:400,status:"CANCELLED"}]);
 assert.equal(JSON.stringify(p).includes("PRIVATE"),false);
 assert.throws(()=>normalizePayment({...payment,currency:"USD"},payment.id,at));
 assert.throws(()=>normalizePayment({...payment,refunds:[{value:51,status:"DONE"}]},payment.id,at));
 assert.throws(()=>normalizePayment({...payment,refunds:[{value:1,status:"OTHER"}]},payment.id,at));
});
test("disputa, vitória aguardando crédito, estorno parcial, integral e dinheiro são estados diferentes",()=>{
 assert.equal(classifyFinancialStatus("CHARGEBACK_REQUESTED"),"chargeback_requested");
 assert.equal(classifyFinancialStatus("CHARGEBACK_DISPUTE"),"disputed");
 assert.equal(classifyFinancialStatus("AWAITING_CHARGEBACK_REVERSAL"),"dispute_won_pending_credit");
 assert.equal(classifyFinancialStatus("PARTIALLY_REFUNDED"),"partially_refunded");
 assert.equal(classifyFinancialStatus("REFUNDED"),"refunded");
 assert.equal(classifyFinancialStatus("RECEIVED_IN_CASH"),"manual_receipt");
 assert.equal(classifyFinancialStatus("FUTURE_STATUS"),"unknown");
});
test("períodos semiabertos não preenchem lacunas; outra cobrança não reativa contrato encerrado",()=>{
 const active={renewalDisabled:false,terminationEffectiveOn:null,administrativelySuspended:false};
 const first=fact(),future=fact({chargeId:"pay_2",coverage:{start:"2027-02-01",endExclusive:"2027-03-01"}});
 assert.equal(verifiedCoverageAt([first,future],"contract-a","2026-12-31",{renewalDisabled:false,terminationEffectiveOn:null,administrativelySuspended:false}),first);
 assert.equal(verifiedCoverageAt([first,future],"contract-a","2027-01-01",{renewalDisabled:false,terminationEffectiveOn:null,administrativelySuspended:false}),null);
 assert.equal(verifiedCoverageAt([first,future],"contract-a","2027-01-15",{renewalDisabled:false,terminationEffectiveOn:null,administrativelySuspended:false}),null);
 assert.equal(verifiedCoverageAt([first,future],"contract-a","2027-02-01",{renewalDisabled:false,terminationEffectiveOn:null,administrativelySuspended:false}),future);
 assert.equal(verifiedCoverageAt([first,future],"contract-a","2027-02-01",{renewalDisabled:true,terminationEffectiveOn:"2027-02-01",administrativelySuspended:false}),null);
 assert.equal(verifiedCoverageAt([first],"another-contract","2026-12-04",{renewalDisabled:false,terminationEffectiveOn:null,administrativelySuspended:false}),null);
});
test("fato mais recente impede retorno atrasado de estado e admite recuperação legítima de disputa",()=>{
 const first=fact(),disputed=fact({state:"disputed",observationId:"obs2",observedAt:"2026-12-04T12:01:00Z",reconciliation:"review"}),won=fact({state:"received",observationId:"obs3",observedAt:"2026-12-04T12:02:00Z"});
 assert.equal(verifiedCoverageAt([disputed,first],"contract-a","2026-12-04",{renewalDisabled:false,terminationEffectiveOn:null,administrativelySuspended:false}),null);
 assert.equal(verifiedCoverageAt([won,first,disputed],"contract-a","2026-12-04",{renewalDisabled:false,terminationEffectiveOn:null,administrativelySuspended:false}),won);
 assert.equal(verifiedCoverageAt([first,fact({state:"refunded",returned:money(5000),observedAt:"2026-12-04T12:03:00Z"})],"contract-a","2026-12-04",{renewalDisabled:false,terminationEffectiveOn:null,administrativelySuspended:false}),null);
});
test("limites de execução e isolamento de falhas",async()=>{
 let total=0,active=0,peak=0;
 const r=await runBoundedWorkers({concurrency:4,maxJobs:21,budgetMs:1000},async()=>{const n=++total;active++;peak=Math.max(peak,active);await new Promise(resolve=>setTimeout(resolve,1));active--;if(n%7===0)throw Error("timeout");return "done";});
 assert.equal(r.done,18);assert.equal(r.failed,3);assert.equal(total,21);assert.equal(peak,4);
 assert.equal(boundedInteger("1000",4,1,8),4);
});

test("cancelar renovação preserva cobertura paga e suspensão administrativa não",()=>{
 const paid=fact();
 assert.equal(verifiedCoverageAt([paid],"contract-a","2026-12-04",{renewalDisabled:true,terminationEffectiveOn:null,administrativelySuspended:false}),paid);
 assert.equal(verifiedCoverageAt([paid],"contract-a","2026-12-04",{renewalDisabled:true,terminationEffectiveOn:null,administrativelySuspended:true}),null);
 assert.equal(verifiedCoverageAt([paid],"contract-a","2027-01-01",{renewalDisabled:true,terminationEffectiveOn:null,administrativelySuspended:false}),null);
});
