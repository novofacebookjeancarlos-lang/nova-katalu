import test from "node:test";
import assert from "node:assert/strict";
import {createStockBatch, matchesStockSearch, resumeStockBatch} from "../src/components/merchant/stock-batch.ts";

test("search combines product, variant and SKU, ignoring accents and case", () => {
  assert.equal(matchesStockSearch("Camisa São Paulo · 24 · ABC-04", "sao 24 abc"), true);
  assert.equal(matchesStockSearch("Camisa São Paulo · 24 · ABC-04", "26"), false);
  assert.equal(matchesStockSearch("Camisa", ""), true);
});

test("batch deduplicates IDs and resumes using the same operation key after an ambiguous result", async () => {
  let next=0;
  const batch=createStockBatch(["a","b","a","c"],10,"Reposição",()=>String(++next));
  const calls=[];
  await assert.rejects(resumeStockBatch(batch,async item=>{
    calls.push(item);
    if(item.variation==="b")throw Error("timeout");
  }));
  assert.equal(batch.completed,1);
  await resumeStockBatch(batch,async item=>{calls.push(item);});
  assert.equal(batch.completed,3);
  assert.deepEqual(calls.map(x=>[x.variation,x.operationId]),[["a","1"],["b","2"],["b","2"],["c","3"]]);
});

test("batch rejects empty selection, zero, fractions and out-of-range quantities",()=>{
  for(const [ids,quantity] of [[[],1],[["a"],0],[["a"],1.5],[["a"],2147483648]]) {
    assert.throws(()=>createStockBatch(ids,quantity,"motivo",()=> "id"));
  }
  assert.equal(createStockBatch(["a"],-1,"motivo",()=> "id").quantity,-1);
});
