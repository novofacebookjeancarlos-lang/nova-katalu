import {test} from "node:test";
import assert from "node:assert/strict";
import {quantityDraft,quantityValue,numberOrBlank,numberFromDraft} from "../src/lib/numeric-input.ts";
test("campo aceita vazio sem reintroduzir zero ou um",()=>{
 assert.equal(quantityDraft("",10,1),"");
 assert.equal(quantityDraft("",10,0),"");
 assert.equal(quantityDraft("5",10,1),"5");
 assert.equal(quantityDraft("0",10,0),"0");
 assert.equal(quantityDraft("20",10,1),"10");
 assert.equal(quantityValue("",10),1);
 assert.equal(numberOrBlank(numberFromDraft("")),"");
 assert.equal(numberOrBlank(numberFromDraft("0")),0);
 assert.equal(numberFromDraft("12.35",100),1235);
});
