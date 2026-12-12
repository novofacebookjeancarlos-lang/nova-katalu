import {test} from "node:test";
import assert from "node:assert/strict";
import {accountantSignature,validAccountantLink,monthlySummary} from "../src/features/erp-export/accountant-policy.ts";
test("link contador é vinculado ao ID, exige segredo e rejeita alteração",()=>{
 const id="a0000000-0000-4000-8000-000000000001",secret="s".repeat(40),sig=accountantSignature(id,secret);
 assert.equal(validAccountantLink(id,sig,secret),true);
 assert.equal(validAccountantLink(id,sig,"t".repeat(40)),false);
 assert.equal(validAccountantLink(id.slice(0,-1)+"2",sig,secret),false);
 assert.equal(validAccountantLink(id,sig.slice(1),secret),false);
 assert.equal(validAccountantLink(id,sig,""),false);
});
test("resumo distingue vendas, estornos e despesas sem confundir saldo bancário",()=>{
 assert.deepEqual(monthlySummary([{kind:"venda_online",amount:10000},{kind:"venda_whatsapp",amount:2000},{kind:"estorno_online",amount:-1000},{kind:"despesa_paga",amount:-3000}]),{sales:12000,refunds:1000,expenses:3000,net:8000});
});
