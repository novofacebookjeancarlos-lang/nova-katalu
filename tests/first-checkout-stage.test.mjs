import { test } from "node:test";
import assert from "node:assert/strict";
import { planAccountSummary, publicBasePlans, lastCoveredDate, parseCommercialState } from "../src/features/commercial-ui/contracts.ts";
import { checkoutStage } from "../src/features/commercial-ui/checkout-stage.ts";

const newMerchant = {allowed:false,panelAllowed:false,publicAllowed:false,reason:"not_contracted",source:"none",mode:null};
const pendingInitial = {operationId:"fixture-initial",kind:"initial",state:"pending",scheduledFor:null,validUntil:null};

test("first purchase has dedicated selection and review, not subscription administration", () => {
  assert.equal(checkoutStage(null,false,false),"choose");
  assert.equal(checkoutStage(newMerchant,false,false),"choose");
  assert.equal(checkoutStage(newMerchant,true,false),"review");
});
test("an accepted or resumable initial purchase stays in payment until canonical entitlement is granted", () => {
  assert.equal(checkoutStage(newMerchant,false,true),"payment");
  assert.equal(checkoutStage({...newMerchant,subscriptionId:"fixture",pendingOperations:[pendingInitial]},false,false),"payment");
  assert.equal(checkoutStage({...newMerchant,allowed:true},false,true),"account");
});
test("existing contracts and non-initial operations retain account management", () => {
  assert.equal(checkoutStage({...newMerchant,subscriptionId:"fixture"},true,false),"account");
  assert.equal(checkoutStage({...newMerchant,pendingOperations:[{...pendingInitial,kind:"pix_proportional"}]},false,false),"account");
});

test("courtesy does not present legacy subscription cents as current monthly price",()=>{
 const s=planAccountSummary({...newMerchant,allowed:true,source:"courtesy",mode:"catalog",monthlyTotalCents:500,productsUsed:46,limits:{products:100,photos_per_product:5},activeItems:[{code:"private-test",kind:"base",quantity:1,priceVersion:"1",monthlyUnitCents:2990}]});
 assert.equal(s.granted,true);assert.equal(s.monthly,null);assert.equal(s.label,"Em cortesia");assert.equal(s.remaining,54);assert.equal(s.percent,46);
});
test("paid summary uses covered items, not legacy price or projected items",()=>{
 const s=planAccountSummary({...newMerchant,allowed:true,source:"paid",monthlyTotalCents:500,activeItems:[{code:"plan.catalog.base",kind:"base",quantity:1,priceVersion:"1",monthlyUnitCents:1490},{code:"expansion",kind:"expansion",quantity:2,priceVersion:"1",monthlyUnitCents:200}]});
 assert.equal(s.monthly,1890);assert.equal(s.remaining,null);assert.equal(s.label,"Assinatura ativa");
 assert.equal(planAccountSummary({...newMerchant,allowed:true,source:"paid",monthlyTotalCents:500}).monthly,null);
});

test("self-service selection excludes legacy or private offers even when marked available",()=>{
 const standard={code:"plan.catalog.base",kind:"base",private:false,mode:"catalog"};
 assert.deepEqual(publicBasePlans([standard,{...standard,code:"plan.catalog.private_teste_pagamento",private:true},{...standard,code:"plan.catalog.old"},{...standard,kind:"addon"}]),[standard]);
});
test("coverage end is exclusive in database and inclusive in Portuguese display",()=>{
 assert.equal(lastCoveredDate("2027-01-01"),"31/12/2026");
 assert.equal(lastCoveredDate("2026-02-30"),"A confirmar");
 assert.equal(lastCoveredDate(null),"A confirmar");
});
test("expired access does not show a legacy recurring price or available capacity",()=>{
 const summary=planAccountSummary({...newMerchant,monthlyTotalCents:500,productsUsed:46,limits:{products:100,photos_per_product:5}});
 assert.equal(summary.monthly,null);assert.equal(summary.remaining,null);
});

test("missing or malformed active items never substitute the legacy monthly amount",()=>{
 for(const activeItems of [null,[null],[],[{kind:"addon",quantity:1,monthlyUnitCents:500}]]) {
  assert.equal(planAccountSummary({...newMerchant,allowed:true,source:"paid",monthlyTotalCents:500,activeItems}).monthly,null);
 }
});


test("free trial choice requires a valid server-provided operation and duration",()=>{
 const trialOffer={operationId:"11111111-1111-4111-8111-111111111111",days:7};
 const valid=parseCommercialState({state:{...newMerchant,trialOffer}});
 assert.deepEqual(valid.trialOffer,trialOffer);
 assert.equal(valid.allowed,false);
 assert.equal(parseCommercialState({state:newMerchant}).trialOffer,undefined);
 for(const bad of [{...trialOffer,operationId:"wrong"},{...trialOffer,days:0},{...trialOffer,days:7.5},{...trialOffer,days:31}]){
  assert.throws(()=>parseCommercialState({state:{...newMerchant,trialOffer:bad}}),/COMMERCIAL_STATE_INVALID/);
 }
});
