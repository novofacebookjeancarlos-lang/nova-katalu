import test from "node:test";
import assert from "node:assert/strict";
import { settleVerifiedLinkedCharge } from "../src/lib/asaas.server.ts";

const charge = { id:"pay-1", subscription:"sub-1", value:25.9, dueDate:"2026-12-02", status:"RECEIVED" };

test("conciliação pré-validada executa só RPC idempotente", async () => {
  const calls=[];
  const db={rpc:async(name,params)=>{calls.push({name,params});return {data:true,error:null};}};
  await settleVerifiedLinkedCharge(db,"reconcile:pay-1:RECEIVED",charge,"2026-12-02T12:00:00Z");
  assert.equal(calls.length,1);
  assert.equal(calls[0].name,"apply_billing_snapshot");
  assert.equal(calls[0].params.amount,2590);
  assert.equal(calls[0].params.outcome,"paid");
});
test("evento desconhecido não escreve; cobrança inválida falha fechada", async () => {
  let calls=0;
  const db={rpc:async()=>{calls++;return {data:true,error:null};}};
  await settleVerifiedLinkedCharge(db,"key",{...charge,status:"NAO_MAPEADO"},"2026-12-02");
  assert.equal(calls,0);
  await assert.rejects(()=>settleVerifiedLinkedCharge(db,"key",{...charge,value:0},"2026-12-02"),/Cobrança inválida/);
  assert.equal(calls,0);
});
test("erro na RPC nunca é sucesso", async () => {
  const db={rpc:async()=>({data:false,error:new Error("falha")})};
  await assert.rejects(()=>settleVerifiedLinkedCharge(db,"key",charge,"2026-12-02"),/Cobrança sem vínculo/);
});
