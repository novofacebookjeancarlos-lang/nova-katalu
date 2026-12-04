import { test } from "node:test";
import assert from "node:assert/strict";
import { receiveAsaasWebhook, parseAsaasEvent, routeAsaasPayment } from "../src/features/platform-subscription/asaas-webhook-contract.ts";
import { centsFromAsaas, subscriptionSnapshot, mapAsaasStatus } from "../src/features/platform-subscription/asaas-snapshot.ts";
import { assertCompleteInvoicePage } from "../src/features/platform-subscription/asaas-verified-payment.ts";
const token="test-asaas-secret-at-least-24-characters";
const event={id:"evt_test&1",event:"PAYMENT_RECEIVED",payment:{id:"pay_test",value:0.01,status:"RECEIVED"}};
const req=(body=event,key=token)=>new Request("https://example.test/webhook",{method:"POST",headers:{"asaas-access-token":key},body:JSON.stringify(body)});
const read=r=>r.json();
test("ACK exatamente 200 após aceite; estado e preço do payload não são repassados",async()=>{
 let accepted;
 const response=await receiveAsaasWebhook(req(),token,read,async e=>{accepted=e;});
 assert.equal(response.status,200);
 assert.deepEqual(accepted,{id:"evt_test&1",event:"PAYMENT_RECEIVED",paymentId:"pay_test"});
});
test("webhook falso, inválido, grande e falha de persistência nunca recebem ACK",async()=>{
 let calls=0;const accept=async()=>{calls++;};
 assert.equal((await receiveAsaasWebhook(req(event,"wrong"),token,read,accept)).status,401);
 assert.equal((await receiveAsaasWebhook(req({...event,id:""}),token,read,accept)).status,400);
 assert.equal((await receiveAsaasWebhook(req(),token,async()=>{throw Error("large")},accept,()=>true)).status,413);
 assert.equal(calls,0);
 assert.equal((await receiveAsaasWebhook(req(),token,read,async()=>{throw Error("secret") })).status,503);
});
test("evento não financeiro é ignorado sem invocar liquidação",async()=>{
 assert.equal((await receiveAsaasWebhook(req({id:"evt_2",event:"ACCOUNT_UPDATED"}),token,read,async()=>{assert.fail()})).status,200);
 assert.throws(()=>parseAsaasEvent({...event,id:"reconcile:pay_test:RECEIVED"}));
});
const linked={customer_ref:"cus_test",provider_environment:"production"};
const charge={id:"pay_test",subscription:"sub_test",customer:"cus_test",billingType:"PIX",currency:"BRL",value:22.9,dueDate:"2026-12-04",status:"RECEIVED"};
const snap=(patch={},environment="production")=>subscriptionSnapshot({...charge,...patch},linked,environment);
test("snapshot confirmado, recebido, pendente, vencido, cancelado e estornado",()=>{
 for(const [status,outcome] of Object.entries({CONFIRMED:"paid",RECEIVED:"paid",PENDING:"pending",OVERDUE:"late",DELETED:"canceled",REFUNDED:"reversed"}))
   assert.deepEqual(snap({status}),{amount:2290,outcome});
 assert.equal(snap({status:"PENDING",deleted:true}).outcome,"canceled");
 assert.throws(()=>snap({status:"RECEIVED",deleted:true}));
 assert.equal(mapAsaasStatus("toString"),undefined);
});
test("rejeita cliente, ambiente, moeda, método, data, centavos e estado não modelado",()=>{
 for(const patch of [{customer:"cus_other"},{currency:"USD"},{billingType:"CREDIT_CARD"},{dueDate:"2026-02-30"},{value:1.001},{value:"22.90"},{status:"PARTIALLY_REFUNDED"},{status:"REFUND_IN_PROGRESS"},{status:"CHARGEBACK_DISPUTE"},{status:"CHARGEBACK_REQUESTED"},{status:"AWAITING_CHARGEBACK_REVERSAL"},{status:"RECEIVED_IN_CASH"}])
   assert.throws(()=>snap(patch));
 assert.throws(()=>snap({},"sandbox"));
 for(const value of [NaN,Infinity,-1,0,21474836.48])assert.throws(()=>centsFromAsaas(value));
});
test("ACK duplicado só após o repositório idempotente aceitar; retentativa após falha",async()=>{
 const persisted=new Set();let effects=0,fail=true;
 const accept=async e=>{if(fail){fail=false;throw Error("db down")}if(!persisted.has(e.id)){persisted.add(e.id);effects++;}};
 assert.equal((await receiveAsaasWebhook(req(),token,read,accept)).status,503);
 assert.equal((await receiveAsaasWebhook(req(),token,read,accept)).status,200);
 assert.equal((await receiveAsaasWebhook(req(),token,read,accept)).status,200);
 assert.equal(effects,1);
});

test("eventos fora de ordem consultam sempre o snapshot atual do provedor",async()=>{
 const settled=[];
 const deps={readPayment:async()=>({...charge,status:"REFUNDED"}),applyTopup:async()=>false,verifySubscription:async()=>true,settle:async(id,c)=>{settled.push([id,c.status]);}};
 await routeAsaasPayment({id:"evt_new",event:"PAYMENT_REFUNDED",paymentId:"pay_test"},deps);
 await routeAsaasPayment({id:"evt_old",event:"PAYMENT_RECEIVED",paymentId:"pay_test"},deps);
 assert.deepEqual(settled,[["evt_new","REFUNDED"],["evt_old","REFUNDED"]]);
});
test("pagamento desconhecido ou divergente não é descartado como sucesso",async()=>{
 const e={id:"evt_test",event:"PAYMENT_RECEIVED",paymentId:"pay_test"};
 const deps={readPayment:async()=>charge,applyTopup:async()=>false,verifySubscription:async()=>false,settle:async()=>assert.fail()};
 await assert.rejects(routeAsaasPayment(e,deps),/BILLING_UNLINKED_PAYMENT/);
 await assert.rejects(routeAsaasPayment(e,{...deps,readPayment:async()=>({...charge,id:"pay_other"})}),/BILLING_IDENTITY_MISMATCH/);
 await routeAsaasPayment(e,{...deps,applyTopup:async()=>true});
});

test("gateway rejeita lista parcial, duplicada ou de outra identidade financeira",()=>{
 const valid=[charge];
 assert.doesNotThrow(()=>assertCompleteInvoicePage(valid,false,"sub_test","cus_test"));
 assert.doesNotThrow(()=>assertCompleteInvoicePage([],false,"sub_test","cus_test"));
 for(const flag of [true,undefined,null,"false"])assert.throws(()=>assertCompleteInvoicePage(valid,flag,"sub_test","cus_test"),/BILLING_QUOTE_PAYMENT_SCOPE/);
 for(const list of [[charge,charge],[null],[{...charge,id:"wrong"}],[{...charge,customer:"cus_other"}],[{...charge,subscription:"sub_other"}],Array.from({length:101},(_,i)=>({...charge,id:"pay_"+i}))])
  assert.throws(()=>assertCompleteInvoicePage(list,false,"sub_test","cus_test"),/BILLING_QUOTE_PAYMENT_SCOPE/);
 assert.throws(()=>assertCompleteInvoicePage(valid,false,"sub_test",null),/BILLING_QUOTE_PAYMENT_SCOPE/);
});

test("Asaas V3 preserves the emitting account and ignores the parent and payload amount", async () => {
 const accountId = "aaaaaaaa-0000-4000-8000-000000000001";
 const account = { id: accountId.toUpperCase(), ownerId: "bbbbbbbb-0000-4000-8000-000000000002" };
 for (const type of ["PAYMENT_CONFIRMED","PAYMENT_RECEIVED","PAYMENT_OVERDUE","PAYMENT_REFUNDED","PAYMENT_CHARGEBACK_REQUESTED","PAYMENT_CHARGEBACK_DISPUTE"]) {
   const payload = { ...event, event: type, account, dateCreated: "2026-12-03 03:09:28" };
   assert.deepEqual(parseAsaasEvent(payload), { id: event.id, event: type, paymentId: event.payment.id, accountId });
 }
 assert.throws(() => parseAsaasEvent({ ...event, account: { id: "not-a-uuid" } }), /INVALID_ACCOUNT/);

 let persist, entered;
 const pending = new Promise(resolve => { persist = resolve; });
 const called = new Promise(resolve => { entered = resolve; });
 let acknowledged = false;
 const response = receiveAsaasWebhook(req({ ...event, account }), token, read, async () => {
   entered();
   await pending;
 }).then(value => { acknowledged = true; return value; });
 await called;
 assert.equal(acknowledged, false);
 persist();
 assert.equal((await response).status, 200);
});
