import { test } from "node:test";
import assert from "node:assert/strict";
import { planAccountSummary } from "../src/features/commercial-ui/contracts.ts";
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
